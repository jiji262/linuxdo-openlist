import type { ProjectsDataset } from "../types";
import { readable } from "./archive.ts";
import { projectAt, scopes } from "./catalog.ts";
import { unpackArchive } from "./packed.ts";
import { openIndex, restoreDetails, type Catalog } from "./searchIndex.ts";

export function parseHome(value?: string | null): ProjectsDataset | undefined {
  if (!value) return;
  try {
    const seed = JSON.parse(value);
    if (seed?.isPartial === true && readable(seed) && seed.items.length) return seed;
  } catch {
    // 内嵌数据不可用时，仍能通过首批接口进入首页。
  }
}

export function initialHome({ location, document } = window) {
  if (location.pathname !== "/") return;
  return parseHome(document.getElementById("openlist-home")?.textContent);
}

export function indexedView(data: Catalog, seed?: ProjectsDataset): Catalog {
  if (!data.stage || !seed?.isPartial || data.updatedAt !== seed.updatedAt) return data;
  // 推荐词与首屏卡片已携带完整项目，保持其摘要命中和配图，不再为它们取详情。
  const known = new Map(seed.items.map(p => [p.id, p]));
  return { ...data, items: data.items.map(p => known.get(p.id) ?? p) };
}

export function needsDetails(data: Catalog | undefined, path: string, seed?: ProjectsDataset) {
  if (data?.stage !== "search") return false;
  const match = /^\/projects\/(\d+)\/?$/.exec(path);
  const item = match && projectAt(data.items, match[1]);
  return Boolean(item && !seed?.items.includes(item));
}

export function searchesSummaries(params: URLSearchParams) {
  const scope = params.get("scope");
  return Boolean(params.get("q")?.trim()) && !(scope && Object.hasOwn(scopes, scope));
}

// 双栏和普通目录使用同一批候选。摘要到达前，全文查询只能显示当前已匹配项。
export function directoryFor(directory: Catalog | undefined, url: URL) {
  if (!directory) return;
  const path = url.pathname.replace(/\/$/, "") || "/";
  if (path === "/stats") return directory;
  const params = url.searchParams;
  if (path !== "/") return;
  return searchesSummaries(params) ? { ...directory, isPartial: true } : directory;
}

type Read = (url: string) => Promise<ProjectsDataset>;

type ArchivePage = { fetch: typeof fetch; openlistArchive?: Promise<Response> };

export async function fetchDataset(page: ArchivePage, url: string, signal: AbortSignal) {
  if (url !== "/api/projects" || !page.openlistArchive) return page.fetch(url, { signal });
  const response = await page.openlistArchive;
  if (signal.aborted) throw new DOMException("归档请求已取消", "AbortError");
  delete page.openlistArchive;
  return response;
}

function requireFull(data: ProjectsDataset) {
  if (data.isPartial || data.items.length !== data.stats.totalProjects) throw Error("全量归档不完整");
  return data;
}

function documentReady(doc: Document, signal: AbortSignal, index = false) {
  return new Promise<void>(resolve => {
    function finish() {
      doc.removeEventListener("DOMContentLoaded", finish);
      doc.removeEventListener("openlist:index", finish);
      signal.removeEventListener("abort", finish);
      resolve();
    }
    if (signal.aborted || doc.readyState !== "loading" || (index && doc.getElementById("openlist-index-end"))) return resolve();
    doc.addEventListener("DOMContentLoaded", finish);
    if (index) doc.addEventListener("openlist:index", finish);
    signal.addEventListener("abort", finish);
  });
}

function matchesSnapshot(data: ProjectsDataset, version: string) {
  if (data.dataSource !== "neon-postgres" || !readable(data) || data.isPartial) return false;
  if (new Date(data.updatedAt).toISOString() !== version) return false;
  const ids = new Set<number>();
  let topics = 0;
  for (const item of data.items) {
    if (item.postCount !== (item.posts?.length || 1)) return false;
    ids.add(item.id);
    topics += item.postCount;
  }
  return ids.size === data.stats.totalProjects && topics === data.stats.totalTopics;
}

type Options = { version?: string; onIndex?: (data: Catalog) => void };

function payload(doc: Document, key: string) {
  return JSON.parse(doc.getElementById("openlist-" + key)?.textContent ?? "");
}

function checkActive(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("归档请求已取消", "AbortError");
}

async function readIndex(doc: Document, signal: AbortSignal, { version, onIndex }: Options) {
  const { directory, complete } = openIndex(payload(doc, "index"));
  if (!version || !matchesSnapshot(directory, version)) return;
  onIndex?.(directory);
  await documentReady(doc, signal);
  checkActive(signal);
  return complete(payload(doc, "summaries"));
}

function clearBlocks(doc: Document) {
  for (const id of ["version", "archive", "index", "index-end", "summaries"]) {
    doc.getElementById("openlist-" + id)?.remove();
  }
}

function readWhole(doc: Document, version: string) {
  const data = unpackArchive(payload(doc, "archive"));
  if (matchesSnapshot(data, version)) return data;
}

// 分段标记必须在对应 JSON 结束后才可见。取消时保留原始数据，供下次挂载使用。
export async function takeArchive(doc: Document, signal: AbortSignal, options: string | Options = {}) {
  const marker = doc.getElementById("openlist-version") as HTMLMetaElement | null;
  if (!marker) return;
  const { version, onIndex } = typeof options === "string" ? { version: options } : options;
  const split = marker.dataset?.split !== undefined;
  await documentReady(doc, signal, split);
  checkActive(signal);
  try {
    if (version && Date.parse(version) !== Date.parse(marker.content)) return;
    if (split) return await readIndex(doc, signal, { version: marker.content, onIndex });
    return readWhole(doc, marker.content);
  } catch {
    // 内容缺失或无效时，继续请求原先的完整归档。
    checkActive(signal);
  } finally {
    if (!signal.aborted) clearBlocks(doc);
  }
}

export async function fullArchive(read: Read, version?: string) {
  const url = "/api/projects";
  let data = await read(url);
  // 首页和归档独立缓存。同步后两者有短暂版本差时，避免新项目突然消失。
  if (version && Date.parse(data.updatedAt) < Date.parse(version)) {
    data = await read(url + "?version=" + encodeURIComponent(version));
    if (Date.parse(data.updatedAt) < Date.parse(version)) throw Error("全量归档版本过旧");
  }
  return requireFull(data);
}

export async function loadDetails(data: Catalog, signal: AbortSignal, get: typeof fetch = fetch) {
  if (!data.stage) return data;
  if (data.stage !== "search") throw Error("检索数据尚未就绪");
  async function request(url: string) {
    checkActive(signal);
    const response = await get(url, { signal });
    if (!response.ok) throw Error(String(response.status));
    return response.json();
  }
  try {
    return restoreDetails(data, await request("/openlist-details"));
  } catch {
    // 独立缓存可能跨日。整份替换，绝不将其他版本的地址拼到当前项目上。
    checkActive(signal);
    return fullArchive(async url => {
      const next = await request(url);
      if (!matchesSnapshot(next, next.updatedAt)) throw Error("归档数据不完整");
      return next;
    }, data.updatedAt);
  }
}

export async function loadArchive(read: Read, signal: AbortSignal, version?: string) {
  try {
    return { current: await fullArchive(read, version) };
  } catch (error) {
    if (signal.aborted) throw error;
    const local = requireFull(await read("/data/projects.json"));
    if (version && Date.parse(local.updatedAt) < Date.parse(version)) return { history: local };
    return { current: local };
  }
}
