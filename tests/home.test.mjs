import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { brotliCompressSync } from "node:zlib";
import { filterProjects, PAGE_SIZE } from "../src/utils/catalog.ts";

const source = JSON.parse(readFileSync(new URL("../public/data/projects.json", import.meta.url)));
const data = { ...source, dataSource: "neon-postgres" };
const queries = ["截图 OCR", "远程桌面", "RSS 阅读", "自托管 笔记"];
const match = (items, q) => filterProjects(items, new URLSearchParams({ q }), Date.parse(data.updatedAt));

function startPage(fetch) {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /<link[^>]+as="fetch"[^>]+href="\/api\/projects"/);
  const script = html.match(/<script id="openlist-preload">([^<]+)<\/script>/);
  assert.ok(script, "缺少首屏归档请求");
  const window = { fetch };
  runInNewContext(script[1], { window, fetch, Response });
  return window;
}

test("首屏只下载一次全量归档，版本请求和重试不复用已读取的响应", async () => {
  const { fetchDataset } = await import("../src/utils/home.ts");
  const requests = [];
  const page = startPage(async url => new Response(String(requests.push(url))));
  const read = async url => (await fetchDataset(page, url, new AbortController().signal)).text();
  assert.deepEqual(requests, ["/api/projects"]);
  assert.equal(await read("/api/projects?mode=initial"), "2");
  assert.equal(await read("/api/projects"), "1");
  assert.equal(await read("/api/projects?version=2"), "3");
  assert.equal(await read("/api/projects"), "4");
  assert.deepEqual(requests, ["/api/projects", "/api/projects?mode=initial", "/api/projects?version=2", "/api/projects"]);
});

test("提前请求失败时仍可回退并重试，取消的页面不会消耗响应", async () => {
  const { fetchDataset } = await import("../src/utils/home.ts");
  let count = 0;
  const page = startPage(async () => {
    if (++count === 1) throw Error("网络断开");
    return new Response("已恢复");
  });
  const read = signal => fetchDataset(page, "/api/projects", signal);
  await assert.rejects(read(AbortSignal.abort()), { name: "AbortError" });
  assert.equal((await read(new AbortController().signal)).ok, false);
  assert.equal(await (await read(new AbortController().signal)).text(), "已恢复");
  assert.equal(count, 2);
});

test("没有 throwIfAborted 的浏览器也能取消并接收同一次提前请求", async () => {
  const { fetchDataset } = await import("../src/utils/home.ts");
  const page = startPage(async () => new Response("在线归档"));
  const read = aborted => fetchDataset(page, "/api/projects", { aborted });
  await assert.rejects(read(true), { name: "AbortError" });
  assert.equal(await (await read(false)).text(), "在线归档");
  assert.equal(page.openlistArchive, undefined);
});

test("首屏保留最新一页和全部推荐词命中项，保序去重且不修改原归档", async () => {
  const { homeDataset } = await import("../server/home.mjs");
  const original = JSON.stringify(data);
  const first = homeDataset(data);
  const newest = match(data.items, "").slice(0, PAGE_SIZE);
  assert.equal(first.isPartial, true);
  assert.deepEqual(first.stats, data.stats);
  assert.equal(first.updatedAt, data.updatedAt);
  assert.deepEqual(match(first.items, "").slice(0, PAGE_SIZE), newest);
  const required = new Set(newest.map(p => p.id));
  for (const q of queries) {
    const results = match(data.items, q);
    assert.ok(results.length);
    assert.deepEqual(match(first.items, q), results);
    for (const p of results) required.add(p.id);
  }
  assert.equal(first.items.length, required.size);
  assert.equal(JSON.stringify(data), original);
});

test("首屏拒绝部分、缺项目或字段不合法的全量输入", async () => {
  const { homeDataset } = await import("../server/home.mjs");
  assert.throws(() => homeDataset({ ...data, isPartial: true }), /归档/);
  assert.throws(() => homeDataset({ ...data, items: data.items.slice(1) }), /归档/);
  assert.throws(() => homeDataset({ ...data, items: [{}, ...data.items.slice(1)] }), /归档/);
});

test("首批可见内容先于内嵌数据送达，正文和脚本使用同一次选取的项目", async () => {
  const { renderHome } = await import("../server/home.mjs");
  const template = '<head></head><body><div id="root"></div><script type="module"></script></body>';
  let rendered;
  const html = renderHome(template, data, seed => {
    rendered = seed;
    return '<input name="q"><p>价格 $&</p>';
  });
  assert.ok(html.includes('<div id="root"><input name="q"><p>价格 $&</p></div>'));
  assert.ok(html.indexOf('name="q"') < html.indexOf('id="openlist-home"'));
  assert.ok(html.indexOf('id="openlist-home"') < html.indexOf('type="module"'));
  assert.deepEqual(JSON.parse(html.match(/id="openlist-home">([^<]+)</)[1]), rendered);
  assert.throws(() => renderHome("<head></head>", data, () => ""), /模板/);
});

test("内嵌归档不会被标题中的闭合标签、美元符号或特殊字符截断", async () => {
  const { renderHome, homeDataset } = await import("../server/home.mjs");
  const { parseHome } = await import("../src/utils/home.ts");
  const title = "</sCRipt><script>alert(1)</script><!--\u2028\u2029$&$'\"";
  const items = data.items.map(p => ({ ...p, title }));
  const input = { ...data, items };
  const template = '<html><head></head><body><div id="root"></div></body></html>';
  const page = renderHome(template, input, () => "");
  assert.equal(page.match(/<\/script>/gi)?.length, 1);
  assert.equal(page.includes("<!--"), false);
  const encoded = page.match(/<script type="application\/json" id="openlist-home">([^<]*)<\/script>/)?.[1];
  assert.ok(encoded);
  assert.deepEqual(parseHome(encoded), homeDataset(input));
});

test("缺失或无效的首屏数据不会阻止原来的在线加载", async () => {
  const { parseHome } = await import("../src/utils/home.ts");
  for (const value of [null, "", "bad json", "{}", JSON.stringify({ ...data, items: [], isPartial: true })]) {
    assert.equal(parseHome(value), undefined);
  }
});

test("全量请求复用预加载地址，只有旧 CDN 数据才重新请求当前版本", async () => {
  const { fullArchive } = await import("../src/utils/home.ts");
  const requests = [];
  const older = { ...data, updatedAt: "2025-01-01T00:00:00Z" };
  const read = async url => {
    requests.push(url);
    return url.includes("?") ? data : older;
  };
  assert.equal(await fullArchive(read, older.updatedAt), older);
  assert.deepEqual(requests, ["/api/projects"]);
  assert.equal(await fullArchive(read, data.updatedAt), data);
  assert.equal(requests.length, 3);
  const retried = new URL(requests[2], "https://example.com");
  assert.equal(retried.searchParams.get("version"), data.updatedAt);
  await assert.rejects(fullArchive(async () => older, data.updatedAt), /版本/);
  await assert.rejects(fullArchive(async () => ({ ...data, isPartial: true })), /全量/);
});

test("接口失败仍能打开本地完整归档，但不会自动覆盖更新的首屏", async () => {
  const { loadArchive } = await import("../src/utils/home.ts");
  const read = async url => {
    if (url === "/data/projects.json") return source;
    throw Error("HTTP 503");
  };
  const signal = new AbortController().signal;
  const old = await loadArchive(read, signal, "2026-12-28T00:00:00Z");
  assert.equal(old.history, source);
  assert.equal(old.current, undefined);
  assert.equal((await loadArchive(read, signal)).current, source);
  assert.equal((await loadArchive(read, signal, source.updatedAt)).current, source);
  await assert.rejects(loadArchive(read, AbortSignal.abort()), /503/);
});

function saved(day) {
  const items = [{ ...data.items[0], name: "第一项 " + day }];
  const updatedAt = new Date(day).toISOString();
  const stats = { ...data.stats, totalProjects: items.length };
  const bytes = brotliCompressSync(JSON.stringify({ ...data, items, stats, updatedAt }));
  const full_br = createHash("sha256").update(bytes).digest("hex");
  return { payload: bytes.toString("base64"), updatedAt, checksums: { full_br } };
}

test("同一份首页模板能在同步后生成次日内容，坏快照和过期版本不能替换缓存", async () => {
  const { regenerate } = await import("../server/regenerate-home.mjs");
  const { renderHome } = await import("../server/home.mjs");
  const template = '<head></head><body>本次发布的页面<div id="root"></div></body>';
  const view = (html, archive) => renderHome(html, archive, seed => `<p>${seed.items[0].name}</p>`);
  const first = saved("2026-12-28"), next = saved("2026-12-29");
  const today = await regenerate(template, async () => [first], view);
  const tomorrow = await regenerate(template, async () => [next], view);
  assert.match(tomorrow, /<p>第一项 2026-12-29<\/p>/);
  assert.match(today, /第一项 2026-12-28/);
  assert.match(tomorrow, /第一项 2026-12-29/);
  assert.match(tomorrow, /本次发布的页面/);
  assert.doesNotMatch(tomorrow, /第一项 2026-12-28/);
  await assert.rejects(regenerate(template, async () => []), /快照/);
  await assert.rejects(regenerate(template, async () => [{ ...first, checksums: next.checksums }]), /校验/);
  await assert.rejects(regenerate(template, async () => [{ ...first, updatedAt: next.updatedAt }]), /版本/);
});
