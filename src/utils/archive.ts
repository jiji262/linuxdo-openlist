import type { ProjectItem, ProjectsDataset, RelatedPost } from "../types";

function textList(value: unknown) {
  return Array.isArray(value) && value.every(t => typeof t === "string");
}

function readablePost(post: RelatedPost) {
  return Number.isSafeInteger(post?.id) && textList([post.title, post.createdAt, post.topicUrl, post.authorUsername]) &&
    [post.likes, post.replies, post.views].every(Number.isFinite);
}

function readableProject(p: ProjectItem) {
  if (!p?.author?.username || !Number.isSafeInteger(p.id) || !textList(p.tags)) return false;
  if (!readablePosts(p.posts)) return false;
  if (!textList(p.extraRepos ?? [])) return false;
  const texts = [p.title, p.name, p.summary, p.category, p.author.username, p.topicUrl,
    p.firstCreatedAt, p.createdAt, p.bumpedAt];
  const links = [p.repoSlug, p.repoUrl, p.demoUrl, p.image];
  const counts = [p.likes, p.views, p.replies, p.postCount];
  return textList(texts) && links.every(t => t == null || typeof t === "string") && counts.every(Number.isFinite);
}

function readablePosts(posts?: RelatedPost[]) {
  return posts == null || (Array.isArray(posts) && posts.every(readablePost));
}

export function readable(data: ProjectsDataset) {
  if (!data?.stats || !Array.isArray(data.items) || !Number.isFinite(Date.parse(data.updatedAt))) return false;
  const { monthlyCounts, totalProjects, totalTopics, multiPostProjectsCount, withRepoCount } = data.stats;
  const { totalAuthors, totalLikes, totalViews } = data.stats;
  const counts = [totalProjects, totalTopics, multiPostProjectsCount, withRepoCount, totalAuthors, totalLikes, totalViews];
  return Array.isArray(monthlyCounts) && counts.every(Number.isFinite) && data.items.every(readableProject);
}

export function projectPosts(p: ProjectItem): RelatedPost[] {
  if (!p.posts?.length) return [{ ...p, authorUsername: p.author.username }];
  return [...p.posts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function increment(counts: Map<string, number>, name: string) {
  counts.set(name, (counts.get(name) ?? 0) + 1);
}

function ranking(counts: Map<string, number>) {
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// 榜单和月份明细与目录使用同一批项目。每个项目在同一个月只计一次。
export function archiveFor(items: ProjectItem[]) {
  const tags = new Map<string, number>(), authors = new Map<string, number>();
  const posts = new Map<string, number>(), projects = new Map<string, number>();
  for (const p of items) {
    increment(authors, p.author.username);
    for (const tag of new Set(p.tags)) increment(tags, tag);
    const months = (p.posts?.length ? p.posts : [p]).map(post => post.createdAt.slice(0, 7));
    for (const month of months) increment(posts, month);
    for (const month of new Set(months)) increment(projects, month);
  }
  return {
    tags: ranking(tags),
    authors: ranking(authors),
    months: [...posts.keys()].sort().map(month => ({
      month, count: posts.get(month)!, projects: projects.get(month)!,
    })),
  };
}
