import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { archiveFor } from "../src/utils/archive.ts";
import { filterProjects, projectHref } from "../src/utils/catalog.ts";
import { clues } from "../src/utils/clues.ts";
import { introduction } from "../src/utils/presentation.ts";

const source = JSON.parse(readFileSync(new URL("../public/data/projects.json", import.meta.url)));
const archive = { ...source, dataSource: "neon-postgres" };
const template = '<head><script id="openlist-preload">fetch("/api/projects")</script></head>' +
  '<body><div id="root"></div><script type="module">start()</script></body>';
const transfer = value => JSON.parse(JSON.stringify(value));
const results = (data, params) => filterProjects(data.items, new URLSearchParams(params)).map(p => p.id);

function sample() {
  const items = archive.items.slice(0, 40).map((p, i) => ({
    ...p, title: "这是用于预览的完整项目标题 " + i, summary: "摘要专属词 SSH </ScRiPt><script>bad()</script> " + i,
    image: "https://example.org/detail-only-" + i, extraRepos: ["https://example.org/mirror-" + i],
  }));
  const totalTopics = items.reduce((sum, p) => sum + p.postCount, 0);
  const stats = { ...archive.stats, totalProjects: items.length, totalTopics };
  return { ...archive, items, stats };
}

test("首段索引覆盖所有项目、关联帖和卡片线索，全文和详情分段补齐后逐字段等于原始归档", async () => {
  const { splitArchive, openIndex, restoreDetails } = await import("../src/utils/searchIndex.ts");
  const { index, summaries, details } = transfer(splitArchive(archive));
  const { directory, complete } = openIndex(index);
  assert.ok(Buffer.byteLength(JSON.stringify(index)) < Buffer.byteLength(JSON.stringify(source)) * 0.45);
  assert.equal(directory.items.length, archive.stats.totalProjects);
  assert.deepEqual(archiveFor(directory.items), archiveFor(archive.items));
  const cards = data => data.items.map(p => [projectHref(p), introduction(p), clues(p)]);
  assert.deepEqual(cards(directory), cards(archive));
  for (const params of ["scope=title&q=GitHub", "scope=author&q=an", "scope=project&q=ssh",
    "month=2026-08&multi=1", "platform=Windows", "skill=OCR", "demo=1&sort=views"]) {
    assert.deepEqual(results(directory, params), results(archive, params));
  }
  const search = complete(summaries);
  assert.deepEqual(search.items.map(p => p.summary), archive.items.map(p => p.summary));
  assert.deepEqual(results(search, "q=截图+OCR"), results(archive, "q=截图+OCR"));
  assert.ok(archive.items.some(p => p.image));
  assert.ok(search.items.every(p => !p.image && !p.author.avatar && !p.extraRepos));
  assert.deepEqual(restoreDetails(search, details), archive);
  assert.deepEqual(archive.items, source.items);
});

test("缺行、错序、空值、版本不符的摘要或详情不能覆盖目录", async () => {
  const { splitArchive, openIndex, restoreDetails } = await import("../src/utils/searchIndex.ts");
  const { index, summaries, details } = transfer(splitArchive(sample()));
  const { directory, complete } = openIndex(index);
  const search = complete(summaries);
  assert.deepEqual(results(directory, "q=摘要专属词"), []);
  assert.equal(results(search, "q=摘要专属词").length, 40);
  assert.equal(results(directory, "skill=SSH").length, 40);
  for (const bad of [d => d.rows.pop(), d => d.rows.reverse(), d => d.updatedAt = "2026-12-30T00:00:00Z"]) {
    const a = transfer(summaries), b = transfer(details);
    bad(a);
    bad(b);
    assert.throws(() => complete(a));
    assert.throws(() => restoreDetails(search, b));
  }
  assert.throws(() => restoreDetails(directory, details));
  for (const values of [[null, 1, 0], [], [null, null, "bad"]]) {
    const bad = transfer(details);
    bad.rows[0] = [directory.items[0].id, ...values];
    assert.throws(() => restoreDetails(search, bad));
  }
  const invalid = transfer(index);
  invalid.columns.summary[0] = [["unknown"], []];
  assert.throws(() => openIndex(invalid));
  assert.deepEqual(restoreDetails(complete(summaries), details), sample());
});

test("首页分段发送检索数据，最后一项仅在详情包里包含配图和额外仓库", async () => {
  const { renderHome, renderCompressedHome, renderDetails } = await import("../server/home.mjs");
  const { brotliDecompressSync } = await import("node:zlib");
  const { openIndex, restoreDetails } = await import("../src/utils/searchIndex.ts");
  const data = sample(), render = () => "<input>";
  const page = renderHome(template, data, render);
  assert.ok(page.includes('id="openlist-index"'));
  assert.ok(!page.includes('id="openlist-preload"'));
  assert.ok(!page.includes('id="openlist-archive"'));
  assert.ok(page.indexOf('start()') < page.indexOf('id="openlist-index"'));
  assert.ok(page.indexOf('id="openlist-index"') < page.indexOf('id="openlist-index-end"'));
  assert.ok(page.indexOf('id="openlist-index-end"') < page.indexOf('id="openlist-summaries"'));
  assert.ok(!page.includes("<script>bad()"));
  const index = JSON.parse(page.match(/id="openlist-index">([^<]+)</)[1]);
  const tail = JSON.parse(page.match(/id="openlist-summaries">([^<]+)</)[1]);
  assert.ok(!JSON.stringify(index).includes("摘要专属词"));
  assert.ok(!page.includes("detail-only-39"));
  assert.ok(!page.includes("mirror-39"));
  assert.equal(brotliDecompressSync(await renderCompressedHome(template, data, render)).toString(), page);
  const details = JSON.parse(renderDetails(data));
  assert.deepEqual(restoreDetails(openIndex(index).complete(tail), details), data);
  const changed = sample();
  changed.items[0].newField = true;
  assert.ok(renderHome(template, changed, render).includes('id="openlist-preload"'));
});

async function streamingPage() {
  const { renderHome } = await import("../server/home.mjs");
  const html = renderHome(template, sample(), () => "<input>");
  const page = Object.assign(new EventTarget(), { readyState: "loading" });
  const elements = new Map();
  const put = (id, props) => elements.set(id, { ...props, remove: () => elements.delete(id) });
  put("openlist-version", { content: archive.updatedAt, dataset: { split: "" } });
  const index = html.match(/id="openlist-index">([^<]+)</)[1];
  const summaries = html.match(/id="openlist-summaries">([^<]+)</)[1];
  put("openlist-index", { textContent: index.slice(0, 40) });
  page.getElementById = id => elements.get(id);
  page.index = (value = index) => {
    put("openlist-index", { textContent: value });
    put("openlist-index-end", {});
    page.dispatchEvent(new Event("openlist:index"));
  };
  page.end = (value = summaries) => {
    put("openlist-summaries", { textContent: value });
    page.readyState = "interactive";
    page.dispatchEvent(new Event("DOMContentLoaded"));
  };
  return page;
}

test("索引一到即可按标题检索，摘要到达后才宣布全字段检索就绪，旧索引不污染后续搜索", async () => {
  const { takeArchive } = await import("../src/utils/home.ts");
  const page = await streamingPage(), signal = new AbortController().signal;
  const seen = [];
  const task = takeArchive(page, signal, { onIndex: data => seen.push(data) });
  await Promise.resolve();
  assert.equal(seen.length, 0);
  page.index();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].stage, "directory");
  assert.equal(results(seen[0], "scope=title&q=预览").length, 40);
  assert.equal(results(seen[0], "q=摘要专属词").length, 0);
  page.end();
  const data = await task;
  assert.equal(data.stage, "search");
  assert.equal(results(data, "q=摘要专属词").length, 40);
  assert.equal(page.getElementById("openlist-index"), undefined);
  assert.equal(page.getElementById("openlist-summaries"), undefined);
  assert.equal(await takeArchive(page, signal), undefined);
});

test("中途取消保留原始块，损坏的分段或版本冲突让出给原始接口", async () => {
  const { takeArchive } = await import("../src/utils/home.ts");
  const signal = new AbortController().signal;
  const page = await streamingPage(), stop = new AbortController();
  page.index();
  const task = takeArchive(page, stop.signal, { onIndex: () => stop.abort() });
  await assert.rejects(task, { name: "AbortError" });
  page.end();
  assert.equal((await takeArchive(page, signal)).stage, "search");
  for (const bad of ["index", "summaries", "version"]) {
    const broken = await streamingPage();
    broken.index(bad === "index" ? "{" : undefined);
    broken.end(bad === "summaries" ? "[]" : undefined);
    const version = bad === "version" ? "2026-12-29T00:00:00Z" : archive.updatedAt;
    assert.equal(await takeArchive(broken, signal, version), undefined);
  }
});

test("只有不依赖摘要原文的页面可以提前采用整份目录，全字段搜索标记未完成", async () => {
  const { directoryFor } = await import("../src/utils/home.ts");
  const directory = { ...sample(), stage: "directory" };
  const view = path => directoryFor(directory, new URL(path, "https://openlist.test"));
  for (const path of ["/", "/?scope=author&q=name", "/?scope=title&q=SSH", "/?skill=OCR", "/stats"]) {
    assert.equal(view(path), directory);
  }
  for (const path of ["/?q=SSH", "/?q=SSH&scope=bad"]) assert.equal(view(path).isPartial, true);
  assert.equal(view("/?view=split&page=2"), directory);
  assert.equal(view("/?view=split&q=SSH").isPartial, true);
  for (const path of ["/compare", "/projects/1", "/discover"]) assert.equal(view(path), undefined);
});

test("只在需要时取一次详情，跨日缓存错位退回整版归档，已取消请求不再重试", async () => {
  const { loadDetails } = await import("../src/utils/home.ts");
  const { splitArchive, openIndex } = await import("../src/utils/searchIndex.ts");
  const input = sample(), parts = splitArchive(input);
  const search = openIndex(parts.index).complete(parts.summaries);
  const signal = new AbortController().signal;
  const calls = [];
  const today = async url => {
    calls.push(url);
    return Response.json(parts.details);
  };
  const result = await loadDetails(search, signal, today);
  assert.deepEqual(result, input);
  assert.equal(await loadDetails(result, signal, today), result);
  assert.deepEqual(calls, ["/openlist-details"]);
  const newer = { ...input, updatedAt: "2026-12-30T00:00:00.000Z" };
  const old = { ...input, updatedAt: "2020-01-01T00:00:00.000Z" };
  const stale = async url => {
    calls.push(url);
    if (url === "/openlist-details") return Response.json({ ...parts.details, updatedAt: old.updatedAt });
    return Response.json(url.includes("?") ? newer : old);
  };
  assert.deepEqual(await loadDetails(search, signal, stale), newer);
  assert.deepEqual(calls.slice(1), ["/openlist-details", "/api/projects", "/api/projects?version=" + encodeURIComponent(input.updatedAt)]);
  await assert.rejects(loadDetails(search, signal, async () => Response.error()));
  const stop = new AbortController();
  const interrupted = async url => {
    calls.push(url);
    stop.abort();
    return Response.error();
  };
  await assert.rejects(loadDetails(search, stop.signal, interrupted));
  assert.equal(calls.at(-1), "/openlist-details");
});

test("已匹配的首屏项目不随索引切换而丢失，详情仅复用同版且同编号的首屏项目", async () => {
  const { indexedView, needsDetails } = await import("../src/utils/home.ts");
  const { splitArchive, openIndex } = await import("../src/utils/searchIndex.ts");
  const input = sample(), parts = splitArchive(input);
  const { directory, complete } = openIndex(parts.index);
  const seed = { ...input, isPartial: true, items: input.items.slice(0, 1) };
  const first = projectHref(input.items[0]), second = projectHref(input.items[1]);
  const early = indexedView(directory, seed);
  assert.deepEqual(results(early, "q=摘要专属词"), [input.items[0].id]);
  const search = indexedView(complete(parts.summaries), seed);
  assert.equal(needsDetails(search, first, seed), false);
  assert.equal(search.items[0].image, input.items[0].image);
  assert.equal(needsDetails(search, second, seed), true);
  assert.equal(needsDetails(search, "/projects/99999999999", seed), false);
  assert.equal(needsDetails(search, "/", seed), false);
  const old = { ...seed, updatedAt: "2020-01-01T00:00:00.000Z" };
  assert.equal(indexedView(directory, old), directory);
  assert.equal(needsDetails(complete(parts.summaries), first, old), true);
});

test("详情包单独超限不阻断首页生成，首次进入档案时回退同版全量接口", async () => {
  const { renderDetails, renderHome } = await import("../server/home.mjs");
  const { loadDetails } = await import("../src/utils/home.ts");
  const { splitArchive, openIndex } = await import("../src/utils/searchIndex.ts");
  const input = sample();
  input.items.at(-1).image = "https://example.org/" + "图".repeat(1_450_000);
  assert.ok(renderHome(template, input, () => "<input>").includes('id="openlist-index"'));
  const payload = renderDetails(input);
  assert.deepEqual(JSON.parse(payload), { fallback: true });
  const { index, summaries } = splitArchive(input);
  const search = openIndex(index).complete(summaries);
  const calls = [];
  const found = await loadDetails(search, new AbortController().signal, async url => {
    calls.push(url);
    return url === "/openlist-details" ? new Response(payload) : Response.json(input);
  });
  assert.deepEqual(calls, ["/openlist-details", "/api/projects"]);
  assert.deepEqual(found, input);
});

test("补充包省略重复的配图和头像地址前缀，非标准来源仍按原文还原", async () => {
  const { splitArchive, openIndex, restoreDetails } = await import("../src/utils/searchIndex.ts");
  const input = sample(), item = input.items[0];
  item.image = "https://cdn3.ldstatic.com/optimized/4X/a/b/c/abcdef_2_400x200.jpg";
  input.items[1].image = "https://example.org/x";
  item.author = { username: "Alice", name: "A", avatar: "https://linux.do/user_avatar/linux.do/alice/96/1.png" };
  const { index, summaries, details } = transfer(splitArchive(input));
  const json = JSON.stringify(details.rows[0]);
  assert.ok(!json.includes("https://cdn3.ldstatic.com/"));
  assert.ok(!json.includes("https://linux.do/user_avatar/"));
  const data = openIndex(index).complete(summaries);
  assert.deepEqual(restoreDetails(data, details), input);
  details.rows[0][1] = [true, 123];
  assert.throws(() => restoreDetails(data, details));
});
