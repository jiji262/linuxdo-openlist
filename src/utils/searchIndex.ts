import type { ProjectItem, ProjectsDataset } from "../types";
import { clues, rememberClues } from "./clues.ts";
import { packArchive, packDetail, unpackArchive, unpackDetail } from "./packed.ts";
import { introduction } from "./presentation.ts";

export type Catalog = ProjectsDataset & { stage?: "directory" | "search" };
type Excerpt = string | 0 | [string[], string[]];
type Summary = [number, string];

function excerpt(item: ProjectItem, rows: Summary[]): Excerpt {
  if (item.summary === item.title) return 0;
  // 卡片依赖摘要时直接保留，避免补齐全文时简介跳变。
  if (introduction(item) !== introduction({ ...item, summary: item.title })) return item.summary;
  rows.push([item.id, item.summary]);
  const { platforms, features } = clues(item);
  return [platforms, features];
}

export function detailRows({ updatedAt, items }: ProjectsDataset) {
  return { updatedAt, rows: items.map(packDetail) };
}

export function splitArchive(data: ProjectsDataset) {
  const { meta, columns } = packArchive(data);
  const { image, extra, author, summary, ...common } = columns;
  const rows: Summary[] = [];
  const index = { meta, columns: {
    ...common,
    author: author.map(([username, name]) => [username, name] as const),
    summary: data.items.map(p => excerpt(p, rows)),
  } };
  return { index, summaries: { updatedAt: data.updatedAt, rows }, details: detailRows(data) };
}

type Parts = ReturnType<typeof splitArchive>;

export function openIndex({ meta, columns }: Parts["index"]) {
  const data = unpackArchive({ meta, columns: {
    ...columns,
    author: columns.author.map(([user, name]) => [user, name, null] as const),
    summary: columns.summary.map(s => Array.isArray(s) ? 0 : s),
    image: columns.id.map(() => null), extra: columns.id.map(() => 0 as const),
  } });
  const pending: number[] = [];
  columns.summary.forEach((s, i) => {
    if (!Array.isArray(s)) return;
    rememberClues(data.items[i], { platforms: s[0], features: s[1] });
    pending.push(i);
  });
  const directory: Catalog = { ...data, stage: "directory" };
  function complete({ updatedAt, rows }: Parts["summaries"]): Catalog {
    if (updatedAt !== data.updatedAt || rows.length !== pending.length) throw Error("摘要版本或数量不符");
    const items = data.items.slice();
    pending.forEach((i, j) => {
      const [id, summary] = rows[j];
      if (items[i].id !== id || typeof summary !== "string") throw Error("摘要项目不符");
      // 保留尚未变更的对象，替换摘要时同步失效全文和线索缓存。
      items[i] = { ...items[i], summary };
    });
    return { ...data, items, stage: "search" };
  }
  return { directory, complete };
}

export function restoreDetails(data: Catalog, { updatedAt, rows }: Parts["details"]): ProjectsDataset {
  const { stage, ...archive } = data;
  if (stage !== "search" || updatedAt !== data.updatedAt || rows.length !== data.items.length) {
    throw Error("详情版本或数量不符");
  }
  const items = data.items.map((p, i) => unpackDetail(p, rows[i]));
  return { ...archive, items };
}
