import type { ProjectAuthor, ProjectItem, ProjectsDataset, RelatedPost } from "../types";

const topic = (id: number) => `https://linux.do/t/topic/${id}`;
const github = (slug: string) => `https://github.com/${slug}`;
const avatarBase = (name: string) => `https://linux.do/user_avatar/linux.do/${name.toLowerCase()}/96/`;

// 只省略能够精确重建的字符串，保留自定义链接、时区和毫秒精度。
function timestamp(value: string, base = 0) {
  const ms = Date.parse(value);
  return Number.isFinite(base) && Number.isFinite(ms) && new Date(ms).toISOString() === value ? ms - base : value;
}

function originalTime(value: number | string, base = 0) {
  return typeof value === "number" ? new Date(value + base).toISOString() : value;
}

function imageUrl(value: string | null | readonly [boolean, string]) {
  if (typeof value === "string" || value === null) return value;
  const [original, file] = value;
  const dir = original ? "original" : "optimized";
  return `https://cdn3.ldstatic.com/${dir}/4X/${file[0]}/${file[1]}/${file[2]}/${file}`;
}

function packImage(url: string | null) {
  if (!url) return url;
  const short = [url.includes("/original/"), url.slice(url.lastIndexOf("/") + 1)] as const;
  return imageUrl(short) === url ? short : url;
}

function packAuthor({ username, name, avatar }: ProjectAuthor) {
  const prefix = avatarBase(username);
  const icon = avatar?.startsWith(prefix) ? [avatar.slice(prefix.length)] : avatar;
  return [username, name === username ? 0 : name, icon] as const;
}

function unpackAuthor([username, name, icon]: ReturnType<typeof packAuthor>) {
  const avatar = Array.isArray(icon) ? avatarBase(username) + icon[0] : icon;
  return { username, name: name === 0 ? username : name, avatar };
}

function packPost(post: RelatedPost) {
  return [post.id, post.title, post.authorUsername, timestamp(post.createdAt), post.likes, post.views,
    post.replies, post.topicUrl === topic(post.id) ? 0 : post.topicUrl] as const;
}

function unpackPost(row: ReturnType<typeof packPost>) {
  const [id, title, authorUsername, created, likes, views, replies, url] = row;
  return { id, title, authorUsername, createdAt: originalTime(created), likes, views, replies,
    topicUrl: url === 0 ? topic(id) : url };
}

function repository({ repoSlug, repoHost, repoUrl }: ProjectItem) {
  if (repoSlug && repoHost === "github" && repoUrl === github(repoSlug)) return repoSlug;
  return [repoSlug, repoUrl, repoHost] as const;
}

// 同类值按列排列，供浏览器原生 HTTP 解压。0 与缺省、空串、null 分开处理。
export function packArchive({ items, ...meta }: ProjectsDataset) {
  const columns = {
    id: items.map(p => p.id),
    name: items.map(p => p.name),
    title: items.map(p => p.title),
    summary: items.map(p => p.summary === p.title ? 0 : p.summary),
    repo: items.map(repository),
    key: items.map(p => p.projectKey === p.repoUrl?.toLowerCase() ? 0 : p.projectKey),
    topic: items.map(p => p.topicUrl === topic(p.id) ? 0 : p.topicUrl),
    created: items.map(p => timestamp(p.createdAt)),
    first: items.map(p => timestamp(p.firstCreatedAt, Date.parse(p.createdAt))),
    bumped: items.map(p => timestamp(p.bumpedAt, Date.parse(p.createdAt))),
    category: items.map(p => p.category),
    tags: items.map(p => p.tags),
    author: items.map(p => packAuthor(p.author)),
    likes: items.map(p => p.likes),
    views: items.map(p => p.views),
    replies: items.map(p => p.replies),
    image: items.map(p => packImage(p.image)),
    postCount: items.map(p => p.postCount),
    posts: items.map(p => p.posts?.map(packPost) ?? 0),
    demo: items.map(p => p.demoUrl === undefined ? 0 : p.demoUrl),
    extra: items.map(p => p.extraRepos ?? 0),
  };
  return { meta, columns };
}

type Packed = ReturnType<typeof packArchive>;

function unpackProject(c: Packed["columns"], i: number): ProjectItem {
  const repo = c.repo[i];
  const [repoSlug, repoUrl, repoHost] = typeof repo === "string" ? [repo, github(repo), "github" as const] : repo;
  const createdAt = originalTime(c.created[i]);
  const base = Date.parse(createdAt);
  const id = c.id[i], title = c.title[i], summary = c.summary[i], key = c.key[i], url = c.topic[i];
  const posts = c.posts[i], demo = c.demo[i], extra = c.extra[i];
  return {
    id, name: c.name[i], title, summary: summary === 0 ? title : summary,
    projectKey: key === 0 ? repoUrl!.toLowerCase() : key, repoSlug, repoUrl, repoHost,
    topicUrl: url === 0 ? topic(id) : url, createdAt,
    firstCreatedAt: originalTime(c.first[i], base), bumpedAt: originalTime(c.bumped[i], base),
    category: c.category[i], tags: c.tags[i], author: unpackAuthor(c.author[i]),
    likes: c.likes[i], views: c.views[i], replies: c.replies[i], image: imageUrl(c.image[i]),
    postCount: c.postCount[i],
    ...(posts === 0 ? {} : { posts: posts.map(unpackPost) }),
    ...(demo === 0 ? {} : { demoUrl: demo }),
    ...(extra === 0 ? {} : { extraRepos: extra }),
  };
}

export function unpackArchive({ meta, columns }: Packed): ProjectsDataset {
  const count = meta.stats.totalProjects;
  if (!count || Object.values(columns).some(values => !Array.isArray(values) || values.length !== count)) {
    throw Error("归档列长度不一致");
  }
  return { ...meta, items: columns.id.map((_, i) => unpackProject(columns, i)) };
}
