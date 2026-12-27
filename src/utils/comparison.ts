import type { ProjectItem } from "../types";
import { projectAt, projectId } from "./catalog.ts";
import { clues } from "./clues.ts";
import { formatShortDate } from "./format.ts";
import { introduction } from "./presentation.ts";

export const MAX_PICKS = 3;
const maxLinkedIds = MAX_PICKS * 4;

export function readComparison(params: URLSearchParams) {
  const ids = (params.get("ids") ?? "").split(",", maxLinkedIds);
  const valid = ids.filter(id => /^[1-9]\d*$/.test(id)).map(Number).filter(Number.isSafeInteger);
  return [...new Set(valid)];
}

// 兼容首发和后续帖地址，同一个项目只占一个位置。
export function shortlist(items: ProjectItem[], ids: number[]) {
  const selected = new Set<ProjectItem>();
  for (const id of ids) {
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    const item = projectAt(items, String(id));
    if (item) selected.add(item);
    if (selected.size === MAX_PICKS) break;
  }
  return [...selected];
}

export function comparisonView(params: URLSearchParams) {
  return { only: params.get("diff") === "1", third: params.get("pair") === "3" };
}

type View = Partial<ReturnType<typeof comparisonView>>;

export function selectionHref(ids: number[], view: View = {}) {
  if (!ids.length) return "/compare";
  const diff = view.only && ids.length > 1 ? "&diff=1" : "";
  const pair = view.third && ids.length >= MAX_PICKS ? "&pair=3" : "";
  return "/compare?ids=" + ids.join(",") + diff + pair;
}

export function compareHref(items: ProjectItem[], view?: View) {
  return selectionHref(items.map(projectId), view);
}

type Kind = "text" | "feature" | "repo" | "demo" | "topic";
type Field = [string, (item: ProjectItem) => string, Kind?];

const links: Field[] = [
  ["开源仓库", p => p.repoUrl || "未收录", "repo"],
  ["体验或文档", p => p.demoUrl || "未收录", "demo"],
  ["最新帖子", p => p.title, "topic"],
];
const records: Field[] = [
  ["发布者", p => "@" + p.author.username],
  ["首次发帖", p => formatShortDate(p.firstCreatedAt)],
  ["最新发帖", p => formatShortDate(p.createdAt)],
  ["关联帖", p => p.postCount + " 篇"],
  ["社区点赞", p => p.likes.toLocaleString() + " 赞"],
  ["社区回复", p => p.replies.toLocaleString() + " 条"],
  ["社区浏览", p => p.views.toLocaleString() + " 次"],
];

function capabilities(items: ProjectItem[]): Field[] {
  const names = [...new Set(items.flatMap(p => clues(p).features))];
  const common = (name: string) => Number(items.every(p => clues(p).features.includes(name)));
  names.sort((a,b) => common(a) - common(b));
  return [
    ["项目用途", p => introduction(p) || p.title],
    ["提及平台", p => clues(p).platforms.join("、") || "未提及"],
    ...names.map<Field>(name => [
      name, p => clues(p).features.includes(name) ? "有提及" : "未提及", "feature",
    ]),
  ];
}

export function comparisonRows(items: ProjectItem[], only: boolean) {
  function group(title: string, fields: Field[]) {
    const rows = fields.map(([label, value, kind = "text"]) => {
      const values = items.map(value);
      return { label, kind, values, different: new Set(values).size > 1 };
    });
    return { title, rows: rows.filter(row => !only || row.different) };
  }
  return [
    group("用途与线索", capabilities(items)),
    group("可用入口", links),
    group("社区记录", records),
  ].filter(g => g.rows.length);
}
