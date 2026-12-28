import type { ProjectsDataset } from "../types";
import { readable } from "./archive.ts";

export function parseHome(value?: string | null): ProjectsDataset | undefined {
  if (!value) return;
  try {
    const seed = JSON.parse(value);
    if (seed?.isPartial === true && readable(seed) && seed.items.length) return seed;
  } catch {
    // 内嵌数据不可用时，仍能通过首批接口进入首页。
  }
}

export function initialHome() {
  if (location.pathname !== "/" || location.hash === "#featured" || location.hash === "#insights") return;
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
