import type { ProjectItem } from "../types";

export const PAGE_SIZE = 24;
export const categories = [
  "AI 与 Agent",
  "开发与效率",
  "Web 与应用",
  "桌面与移动",
  "运维与自托管",
  "脚本与扩展",
  "影音与阅读",
  "社区与综合",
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

export function projectHref(item: ProjectItem) {
  // 首发帖编号在后续版本归并后仍可定位项目。
  const first = item.posts?.length
    ? item.posts.reduce((a, b) => (a.createdAt <= b.createdAt ? a : b))
    : undefined;
  return "/projects/" + (first?.id ?? item.id);
}

function searchable(p: ProjectItem) {
  return [
    p.name,
    p.title,
    p.repoSlug,
    p.repoUrl,
    p.summary,
    p.author.username,
    p.author.name,
    ...p.tags,
    ...(p.posts ?? []).map((t) => t.title),
  ]
    .join(" ")
    .toLowerCase();
}

export const sortOptions = {
  newest: "最新发布",
  oldest: "最早发布",
  likes: "最多获赞",
  views: "最多浏览",
  replies: "最多回复",
  posts: "关联帖最多",
};
const sorts: Record<string, (a: ProjectItem, b: ProjectItem) => number> = {
  newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
  oldest: (a, b) => a.createdAt.localeCompare(b.createdAt),
  likes: (a, b) => b.likes - a.likes || b.views - a.views,
  views: (a, b) => b.views - a.views,
  replies: (a, b) => b.replies - a.replies,
  posts: (a, b) => b.postCount - a.postCount || b.likes - a.likes,
};

export function filterProjects(items: ProjectItem[], params: URLSearchParams) {
  const q = params.get("q")?.trim().toLowerCase();
  const month = params.get("month"),
    tag = params.get("tag"),
    author = params.get("author");
  const category = params.get("category"),
    sort = params.get("sort") ?? "newest";
  const days = Number(params.get("days"));
  const since = [7, 30, 90].includes(days) ? Date.now() - days * 86_400_000 : 0;
  return items
    .filter(
      (p) =>
        (!category || category === p.category) &&
        (!tag || p.tags.includes(tag)) &&
        (!author || author === p.author.username) &&
        (!since || Date.parse(p.createdAt) >= since) &&
        (!month || p.createdAt.startsWith(month) || p.posts?.some((t) => t.createdAt.startsWith(month))) &&
        (params.get("repo") !== "1" || p.repoUrl) &&
        (params.get("multi") !== "1" || p.postCount > 1) &&
        (!q || searchable(p).includes(q)),
    )
    .sort(Object.hasOwn(sorts, sort) ? sorts[sort] : sorts.newest);
}
