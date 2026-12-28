import { isDeepStrictEqual } from "node:util";
import { buffer } from "node:stream/consumers";
import { constants, createBrotliCompress } from "node:zlib";
import { readable } from "../src/utils/archive.ts";
import { filterProjects, PAGE_SIZE, suggestions } from "../src/utils/catalog.ts";
import { packArchive, unpackArchive } from "../src/utils/packed.ts";
import { detailRows, openIndex, restoreDetails, splitArchive } from "../src/utils/searchIndex.ts";

const preload = /<script id="openlist-preload">[\s\S]*?<\/script>/;
// 给函数响应头和平台封装留出空间。
const maxPageBytes = 4_300_000;
const maxBinaryBytes = 3_000_000;

const safeJson = data => JSON.stringify(data).replaceAll("<", "\\u003c");
const block = (name, json) => `<script type="application/json" id="openlist-${name}">${json}</script>`;

export function renderDetails(data) {
  const json = JSON.stringify(detailRows(data));
  // 可选的补充信息超出平台响应预算时，仅让档案请求改读原有 API。
  if (Buffer.byteLength(json) > maxPageBytes) return JSON.stringify({ fallback: true });
  return json;
}

function searchBlocks(data) {
  const parts = splitArchive(data);
  const index = safeJson(parts.index), tail = safeJson(parts.summaries);
  const search = openIndex(JSON.parse(index)).complete(JSON.parse(tail));
  const restored = restoreDetails(search, JSON.parse(JSON.stringify(parts.details)));
  if (!isDeepStrictEqual(restored, data)) return;
  const ready = '<script id="openlist-index-end">document.dispatchEvent(new Event("openlist:index"))</script>';
  return block("index", index) + ready + block("summaries", tail);
}

function losslessBlocks(data) {
  try {
    if (data.items.length > PAGE_SIZE) return searchBlocks(data);
    // 不足一页时，首屏已有所有详情，无需额外请求。
    const json = safeJson(packArchive(data));
    if (isDeepStrictEqual(unpackArchive(JSON.parse(json)), data)) return block("archive", json);
  } catch {
    // 上游字段或结构发生变化时，继续通过原 API 读取完整快照。
  }
}

function embedArchive(page, data) {
  if (!preload.test(page) || !page.includes("</body>") || data.dataSource !== "neon-postgres") return page;
  const tag = losslessBlocks(data);
  if (!tag) return page;
  const version = new Date(data.updatedAt).toISOString();
  const split = data.items.length > PAGE_SIZE ? " data-split" : "";
  return page.replace(preload, `<meta id="openlist-version" content="${version}"${split}>`)
    .replace('<script type="module">', '<script type="module" async>')
    .replace("</body>", () => tag + "</body>");
}

// 首页和检索页共用排序、分词及关联帖子规则。保留原始顺序，避免同分项目跳动。
export function homeDataset(data) {
  if (!readable(data) || data.isPartial || !data.items.length || data.items.length !== data.stats.totalProjects) {
    throw Error("首页需要完整归档");
  }
  const search = q => filterProjects(data.items, new URLSearchParams({ q }), Date.parse(data.updatedAt));
  const selected = new Set([...search("").slice(0, PAGE_SIZE), ...suggestions.flatMap(search)]);
  return { ...data, isPartial: true, items: data.items.filter(item => selected.has(item)) };
}

function shell(template, data, render) {
  const root = '<div id="root"></div>';
  if (!template.includes(root)) throw Error("缺少首页模板");
  const seed = homeDataset(data);
  // JSON 位于 script 原始文本中，转义所有标签起点，避免社区内容结束脚本。
  const tag = block("home", safeJson(seed));
  return template.replace(root, () => `<div id="root">${render(seed)}</div>${tag}`);
}

export function renderHome(template, data, render) {
  const page = shell(template, data, render);
  const combined = embedArchive(page, data);
  return Buffer.byteLength(combined) <= maxPageBytes ? combined : page;
}

// 让浏览器分段解压出卡片和启动模块，不必等完整归档到达才显示首屏。
function compress(html) {
  const encoder = createBrotliCompress({
    params: {
      [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
      [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
    },
  });
  const output = buffer(encoder);
  let start = 0;
  for (const id of ["openlist-home", "openlist-archive", "openlist-index", "openlist-summaries"]) {
    const end = html.indexOf(`<script type="application/json" id="${id}">`, start);
    if (end < 0) continue;
    encoder.write(html.slice(start, end));
    encoder.flush(constants.BROTLI_OPERATION_FLUSH);
    start = end;
  }
  encoder.end(html.slice(start));
  return output;
}

export async function renderCompressedHome(template, data, render) {
  const page = shell(template, data, render);
  const bytes = await compress(embedArchive(page, data));
  return bytes.length <= maxBinaryBytes ? bytes : compress(page);
}
