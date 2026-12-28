import type { ProjectItem } from "../types";
import { clues } from "./clues.ts";

export const PAGE_SIZE = 24;
export const suggestions = ["截图 OCR", "远程桌面", "RSS 阅读", "自托管 笔记"];
export const categories = [
  "AI 与 Agent", "开发与效率", "Web 与应用", "桌面与移动",
  "运维与自托管", "脚本与扩展", "影音与阅读", "社区与综合",
];

export function directoryHref(current: URLSearchParams, changes: Record<string, string>) {
  const params = new URLSearchParams(current);
  params.delete("page");
  for (const [key, value] of Object.entries(changes)) {
    if (value) params.set(key, value);
    else params.delete(key);
  }
  return params.size ? "/?" + params.toString() : "/";
}

export function projectAt(items: ProjectItem[], id: string) {
  const target = Number(id);
  return items.find((p) => p.id === target) ?? items.find((p) => p.posts?.some((t) => t.id === target));
}

export function projectId(item: ProjectItem) {
  // 首发帖编号在后续版本归并后仍可定位项目。
  const first = item.posts?.length
    ? item.posts.reduce((a, b) => (a.createdAt <= b.createdAt ? a : b))
    : undefined;
  return first?.id ?? item.id;
}

export function projectHref(item: ProjectItem) {
  return "/projects/" + projectId(item);
}

export function searchTerms(query: string) {
  return [...new Set(query.trim().toLowerCase().split(/\s+/).filter(Boolean))];
}

type SearchText = { project: string; title: string; author: string; all: string };
const documents = new WeakMap<ProjectItem, SearchText>();

function searchable(p: ProjectItem) {
  const saved = documents.get(p);
  if (saved) return saved;
  const project = [p.name, p.repoSlug, p.repoUrl].join(" ").toLowerCase();
  const title = [p.title, ...(p.posts ?? []).map(t => t.title)].join(" ").toLowerCase();
  const author = [p.author.username, p.author.name].join(" ").toLowerCase();
  const all = [project, title, author, p.summary, ...p.tags].join(" ").toLowerCase();
  const doc = { project, title, author, all };
  documents.set(p, doc);
  return doc;
}

export const scopes = { "": "全部字段", project: "项目名与仓库", title: "社区帖标题", author: "发布者" };
export const sortOptions = {
  match: "相关性优先",
  newest: "最新发帖",
  oldest: "最早发帖",
  likes: "最多获赞",
  views: "最多浏览",
  replies: "最多回复",
  posts: "关联帖最多",
};

type Sorter = (a: ProjectItem, b: ProjectItem) => number;
const sorts: Record<string, Sorter> = {
  newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
  oldest: (a, b) => a.createdAt.localeCompare(b.createdAt),
  likes: (a, b) => b.likes - a.likes || b.views - a.views,
  views: (a, b) => b.views - a.views,
  replies: (a, b) => b.replies - a.replies,
  posts: (a, b) => b.postCount - a.postCount || b.likes - a.likes,
};

const weight = { name: 12, title: 6, author: 10, tag: 3, repo: 1 };
function relevance(p: ProjectItem, terms: string[]) {
  const doc = searchable(p);
  let value = p.repoUrl ? weight.repo : 0;
  for (const term of terms) {
    if (terms.length === 1 && doc.project.includes(term)) value += weight.name;
    if (doc.title.includes(term)) value += weight.title;
    if (p.author.username.toLowerCase() === term) value += weight.author;
    if (p.tags.some(t => t.toLowerCase() === term)) value += weight.tag;
  }
  return value;
}

function sortResults(list: ProjectItem[], sort: string, terms: string[]) {
  if (Object.hasOwn(sorts, sort)) return list.sort(sorts[sort]);
  if (!terms.length) return list.sort(sorts.newest);
  // 多词检索不让单个词碰巧出现在名称里的项目挤掉完整标题匹配。
  const score = new Map(list.map(p => [p, relevance(p, terms)]));
  return list.sort((a, b) => score.get(b)! - score.get(a)! || sorts.likes(a, b));
}

function textFilter(params: URLSearchParams, terms: string[]) {
  const scope = params.get("scope");
  const key = scope === "author" || scope === "title" || scope === "project" ? scope : "all";
  return (p: ProjectItem) => {
    if (!terms.length) return true;
    const text = searchable(p)[key];
    return terms.every(term => text.includes(term));
  };
}

const dayMs = 86_400_000;
function timeFilter(params: URLSearchParams, now: number) {
  const month = params.get("month");
  const days = Number(params.get("days"));
  const since = [7, 30, 90].includes(days) ? now - days * dayMs : 0;
  return (p: ProjectItem) => {
    if (since && Date.parse(p.createdAt) < since) return false;
    return !month || p.createdAt.startsWith(month) || p.posts?.some(t => t.createdAt.startsWith(month));
  };
}

function clueFilter(params: URLSearchParams) {
  const platform = params.get("platform"), feature = params.get("skill");
  const demo = params.get("demo") === "1";
  return (p: ProjectItem) =>
    (!demo || p.demoUrl) &&
    (!platform || clues(p).platforms.includes(platform)) &&
    (!feature || clues(p).features.includes(feature));
}

function catalogFilter(params: URLSearchParams) {
  const tag = params.get("tag"), author = params.get("author"), category = params.get("category");
  return (p: ProjectItem) =>
    (!category || category === p.category) && (!tag || p.tags.includes(tag)) &&
    (!author || author === p.author.username);
}

export function filterProjects(items: ProjectItem[], params: URLSearchParams, now = Date.now()) {
  const terms = searchTerms(params.get("q") || "");
  const matches = textFilter(params, terms);
  const within = timeFilter(params, now);
  const hasClues = clueFilter(params);
  const inCatalog = catalogFilter(params);
  const repo = params.get("repo") === "1", multi = params.get("multi") === "1";
  const list = items.filter(p =>
    (!repo || p.repoUrl) && (!multi || p.postCount > 1) && inCatalog(p) && within(p) && matches(p) && hasClues(p)
  );
  return sortResults(list, params.get("sort") || "match", terms);
}
