import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = JSON.parse(readFileSync(new URL("../public/data/projects.json", import.meta.url)));

test("首页归档经过 JSON 传输后逐字段还原全部项目，包含多帖、头像和额外仓库", async () => {
  const { packArchive, unpackArchive } = await import("../src/utils/packed.ts");
  const json = JSON.stringify(packArchive(source));
  assert.ok(Buffer.byteLength(json) < Buffer.byteLength(JSON.stringify(source)) * 0.65);
  assert.deepEqual(unpackArchive(JSON.parse(json)), source);
});

test("自定义链接、非标准时间、null 和空字符串不被改写", async () => {
  const { packArchive, unpackArchive } = await import("../src/utils/packed.ts");
  const unusual = {
    ...source.items[0], title: "短文", summary: "", topicUrl: "", demoUrl: null, extraRepos: [],
    author: { name: "", username: "Other", avatar: "https://other.test/x" },
    image: "https://cdn3.ldstatic.com/original/4X/ab/img", repoHost: "other", repoUrl: "https://other.test",
    createdAt: "时间未知", firstCreatedAt: "2026-01-01T00:00:00.000Z", bumpedAt: "2026-01-02T08:00:00+08:00",
  };
  const input = { ...source, items: [unusual], stats: { ...source.stats, totalProjects: 1 } };
  assert.deepEqual(unpackArchive(JSON.parse(JSON.stringify(packArchive(input)))), input);
});

test("名称可从仓库和标题精确取回时不重复传输，保留大小写、标点和表情", async () => {
  const { packArchive, unpackArchive } = await import("../src/utils/packed.ts");
  const base = source.items[0], slug = "demo/CaseSensitive";
  const name = "开源项目🚀·试用版！", author = { ...base.author, username: "Demo" };
  const items = [
    { ...base, name, title: "发布 " + name + " 今日上新", author, projectKey: "name:demo:开源项目试用版",
      repoHost: null, repoUrl: null, repoSlug: null },
    { ...base, name: "CaseSensitive", repoSlug: slug, repoUrl: "https://github.com/" + slug },
    { ...base, name: "保持原样", title: "保持原样" },
    { ...base, name: "CASESENSITIVE", repoSlug: slug, projectKey: "自定义键" },
  ];
  const input = { ...source, items, stats: { ...source.stats, totalProjects: items.length } };
  const packed = JSON.parse(JSON.stringify(packArchive(input)));
  assert.ok(Buffer.byteLength(JSON.stringify(packed.columns.name)) < Buffer.byteLength(JSON.stringify(items.map(p => p.name))));
  assert.ok(!JSON.stringify(packed.columns.key).includes("name:demo:"));
  assert.deepEqual(unpackArchive(packed), input);
});

const template = '<head><script id="openlist-preload">fetch("/api/projects")</script></head>' +
  '<body><div id="root"></div><script type="module">start()</script></body>';

function dataset(changes = {}) {
  const items = [{ ...source.items[0], ...changes }];
  const stats = { ...source.stats, totalProjects: 1, totalTopics: items[0].postCount };
  return { ...source, dataSource: "neon-postgres", items, stats };
}

test("合包先发送首屏和启动代码，完整归档只出现一次，免除首页 API 请求", async () => {
  const { renderHome } = await import("../server/home.mjs");
  const { unpackArchive } = await import("../src/utils/packed.ts");
  const data = dataset({ summary: "</ScRiPt><script>bad()</script><!-- $& $' $\u2028" });
  const page = renderHome(template, data, () => "<input>");
  assert.ok(!page.includes('fetch("/api/projects")'));
  assert.ok(page.indexOf("<input>") < page.indexOf("start()"));
  assert.ok(page.indexOf("start()") < page.indexOf('id="openlist-archive"'));
  assert.equal(page.match(/id="openlist-archive"/g)?.length, 1);
  assert.ok(!page.includes("<script>bad()"));
  const raw = page.match(/id="openlist-archive">([^<]+)</)[1];
  assert.deepEqual(unpackArchive(JSON.parse(raw)), data);
});

test("有新增字段不能无损还原时保留原有 API，避免丢失内容", async () => {
  const { renderHome } = await import("../server/home.mjs");
  const page = renderHome(template, dataset({ futureLink: "https://example.org/new" }), () => "<input>");
  assert.ok(page.includes('fetch("/api/projects")'));
  assert.ok(!page.includes('id="openlist-archive"'));
});

test("页面按字节而非字符计算上限，超出预算时保留首屏和全量接口", async () => {
  const { renderHome } = await import("../server/home.mjs");
  const huge = template.replace("<head>", "<head><!--" + "字".repeat(1_450_000) + "-->");
  const page = renderHome(huge, dataset(), () => "<input>");
  assert.ok(page.includes('fetch("/api/projects")'));
  assert.ok(page.includes("<input>"));
  assert.ok(!page.includes('id="openlist-archive"'));
});

async function pageOf(data) {
  const { renderHome } = await import("../server/home.mjs");
  const html = renderHome(template, data, () => "<input>");
  const page = Object.assign(new EventTarget(), { readyState: "interactive" });
  const elements = {
    "openlist-version": { content: html.match(/id="openlist-version" content="([^"]*)"/)[1] },
    "openlist-archive": { textContent: html.match(/id="openlist-archive">([^<]+)</)[1] },
  };
  for (const [id, element] of Object.entries(elements)) element.remove = () => delete elements[id];
  page.getElementById = id => elements[id] ?? null;
  return page;
}

test("首页可提前接管输入，等 HTML 传完才读取归档，重试不再消费", async () => {
  const { takeArchive } = await import("../src/utils/home.ts");
  const data = dataset(), page = await pageOf(data);
  const block = page.getElementById("openlist-archive"), raw = block.textContent;
  block.textContent = raw.slice(0, 10);
  page.readyState = "loading";
  const signal = new AbortController().signal;
  const reading = takeArchive(page, signal, data.updatedAt);
  await Promise.resolve();
  block.textContent = raw;
  page.readyState = "interactive";
  page.dispatchEvent(new Event("DOMContentLoaded"));
  assert.deepEqual(await reading, data);
  assert.equal(page.getElementById("openlist-archive"), null);
  assert.equal(await takeArchive(page, signal, data.updatedAt), undefined);
});

test("版本冲突、损坏、缺列、帖子计数不符或在线归档不完整时交回 API", async () => {
  const { takeArchive } = await import("../src/utils/home.ts");
  const data = dataset(), signal = new AbortController().signal;
  const tomorrow = new Date(Date.parse(data.updatedAt) + 86_400_000).toISOString();
  const read = async change => {
    const page = await pageOf(data);
    const block = page.getElementById("openlist-archive");
    const json = JSON.parse(block.textContent);
    change(json);
    block.textContent = JSON.stringify(json);
    return takeArchive(page, signal, data.updatedAt);
  };
  assert.equal(await takeArchive(await pageOf(data), signal, tomorrow), undefined);
  assert.equal(await read(x => x.meta.updatedAt = tomorrow), undefined);
  assert.equal(await read(x => x.columns.id.pop()), undefined);
  assert.equal(await read(x => x.columns.postCount[0]++), undefined);
  assert.equal(await read(x => x.columns.title[0] = null), undefined);
  assert.equal(await read(x => x.meta.isPartial = true), undefined);
  const damaged = await pageOf(data);
  damaged.getElementById("openlist-archive").textContent = "{";
  assert.equal(await takeArchive(damaged, signal, data.updatedAt), undefined);
});

test("取消等待不消费数据，下一次挂载仍可取回全量", { timeout: 1000 }, async () => {
  const { takeArchive } = await import("../src/utils/home.ts");
  const data = dataset(), page = await pageOf(data);
  const controller = new AbortController();
  page.readyState = "loading";
  const loading = takeArchive(page, controller.signal, data.updatedAt);
  controller.abort();
  await assert.rejects(loading, { name: "AbortError" });
  page.readyState = "complete";
  assert.deepEqual(await takeArchive(page, new AbortController().signal, data.updatedAt), data);
});

test("Brotli 版本与常规版还原相同内容，原文超过函数预算时仍完整传输", async () => {
  const { renderCompressedHome, renderHome } = await import("../server/home.mjs");
  const { brotliDecompressSync } = await import("node:zlib");
  const view = () => "<input>";
  const data = dataset();
  const unpack = async html => brotliDecompressSync(await renderCompressedHome(html, data, view)).toString();
  const plain = renderHome(template, data, view);
  assert.equal(await unpack(template), plain);
  const huge = template.replace("<head>", "<head><!--" + "字".repeat(1_450_000) + "-->");
  const page = await unpack(huge);
  assert.ok(page.includes('id="openlist-archive"'));
  assert.ok(!page.includes('fetch("/api/projects")'));
});

test("每日刷新同步替换压缩正文和版本，相同快照的压缩结果保持稳定", async () => {
  const { brotliCompressSync, brotliDecompressSync } = await import("node:zlib");
  const { createHash } = await import("node:crypto");
  const { regenerate } = await import("../server/regenerate-home.mjs");
  const { renderCompressedHome } = await import("../server/home.mjs");
  const render = (html, data) => renderCompressedHome(html, data, () => "<input>");
  const response = async day => {
    const updatedAt = new Date(day).toISOString();
    const bytes = brotliCompressSync(JSON.stringify({ ...dataset({ title: day }), updatedAt }));
    const full_br = createHash("sha256").update(bytes).digest("hex");
    const sql = async () => [{ payload: bytes.toString("base64"), updatedAt, checksums: { full_br } }];
    return regenerate(template, sql, render);
  };
  const today = await response("2026-12-28");
  assert.deepEqual(await response("2026-12-28"), today);
  const next = await response("2026-12-29");
  assert.notDeepEqual(next, today);
  const html = brotliDecompressSync(next).toString();
  assert.match(html, /id="openlist-version" content="2026-12-29T00:00:00.000Z"/);
  assert.ok(html.includes('"title":["2026-12-29"]'));
  assert.ok(!html.includes("2026-12-28"));
});

test("旧发现和统计锚点也使用首页的同版首批，避免抢先请求其他版本", async () => {
  const { initialHome } = await import("../src/utils/home.ts");
  const seed = { ...dataset(), isPartial: true };
  const document = { getElementById: id => id === "openlist-home" ? { textContent: JSON.stringify(seed) } : null };
  for (const hash of ["#featured", "#insights", "#directory", ""]) {
    assert.deepEqual(initialHome({ location: { pathname: "/", hash }, document }), seed);
  }
  assert.equal(initialHome({ location: { pathname: "/stats" }, document }), undefined);
});
