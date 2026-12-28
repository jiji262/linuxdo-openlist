import type { ProjectsDataset } from "../types";
import { readable } from "./archive.ts";
import { unpackArchive } from "./packed.ts";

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

function documentReady(doc: Document, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    function finish() {
      doc.removeEventListener("DOMContentLoaded", finish);
      signal.removeEventListener("abort", finish);
      resolve();
    }
    doc.addEventListener("DOMContentLoaded", finish);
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

function parseArchive(json: string, version: string) {
  try {
    const data = unpackArchive(JSON.parse(json));
    if (matchesSnapshot(data, version)) return data;
  } catch {
    // 内容缺失或无效时，继续请求原先的完整归档。
  }
}

// 入口模块可在文档尾部到达前接管首屏。不能在 JSON 只收到一半时读取。
export async function takeArchive(doc: Document, signal: AbortSignal, version?: string) {
  const marker = doc.getElementById("openlist-version") as HTMLMetaElement | null;
  if (!marker) return;
  if (!signal.aborted && doc.readyState === "loading") await documentReady(doc, signal);
  if (signal.aborted) throw new DOMException("归档请求已取消", "AbortError");
  const block = doc.getElementById("openlist-archive");
  marker.remove();
  if (!block) return;
  block.remove();
  if (version && Date.parse(version) !== Date.parse(marker.content)) return;
  return parseArchive(block.textContent ?? "", marker.content);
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
