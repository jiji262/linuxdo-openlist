import { popularLimit, recentLimit } from "./snapshots.mjs";

const fields = `
  project_key AS "projectKey", id::int AS id, name, title, summary,
  repo_url AS "repoUrl", repo_slug AS "repoSlug", repo_host AS "repoHost",
  extra_repos AS "extraRepos", demo_url AS "demoUrl", topic_url AS "topicUrl",
  created_at AS "createdAt", first_created_at AS "firstCreatedAt", bumped_at AS "bumpedAt",
  category, tags, author, likes, views, replies, image, post_count AS "postCount", posts`;
const allProjects = `SELECT ${fields} FROM projects ORDER BY created_at DESC`;
const initialProjects = `
  SELECT ${fields} FROM projects
  WHERE project_key IN (
    (SELECT project_key FROM projects ORDER BY created_at DESC LIMIT $1)
    UNION
    (SELECT project_key FROM projects WHERE repo_url IS NOT NULL ORDER BY likes DESC LIMIT $2)
  ) ORDER BY created_at DESC`;
const metadata = `
  SELECT updated_at, updated_at::text AS version, source_url, stats
  FROM site_stats WHERE id = 1`;

function timestamp(value) {
  return value instanceof Date ? value.toISOString() : value;
}

function optionalFields(r) {
  const extra = {};
  if (Array.isArray(r.extraRepos) && r.extraRepos.length) extra.extraRepos = r.extraRepos;
  if (r.demoUrl) extra.demoUrl = r.demoUrl;
  if (Array.isArray(r.posts) && r.posts.length > 1) extra.posts = r.posts;
  return extra;
}

function project(r) {
  return {
    id: Number(r.id),
    projectKey: r.projectKey,
    name: r.name,
    title: r.title,
    summary: r.summary,
    repoUrl: r.repoUrl ?? null,
    repoSlug: r.repoSlug ?? null,
    repoHost: r.repoHost ?? null,
    topicUrl: r.topicUrl,
    createdAt: timestamp(r.createdAt),
    firstCreatedAt: timestamp(r.firstCreatedAt),
    bumpedAt: timestamp(r.bumpedAt),
    category: r.category,
    tags: Array.isArray(r.tags) ? r.tags : [],
    author: r.author,
    likes: Number(r.likes || 0),
    views: Number(r.views || 0),
    replies: Number(r.replies || 0),
    image: r.image ?? null,
    postCount: Number(r.postCount || 1),
    ...optionalFields(r),
  };
}

// 统计与项目共用一次只读事务。发布时用原始版本，避免 JS 日期精度丢失。
export async function readArchive(sql, initial = false) {
  const projects = initial
    ? sql.query(initialProjects, [recentLimit, popularLimit])
    : sql.query(allProjects);
  const [[meta], rows] = await sql.transaction(
    [sql.query(metadata), projects],
    { readOnly: true, isolationLevel: "RepeatableRead" },
  );
  if (!meta?.version || !meta.stats) throw Error("归档元数据不完整");
  const dataset = {
    updatedAt: timestamp(meta.updated_at),
    sourceUrl: meta.source_url || "https://linux.do/tag/2234-tag/2234",
    dataSource: "neon-postgres",
    ...(initial ? { isPartial: true } : {}),
    stats: meta.stats,
    items: rows.map(project),
  };
  return { version: meta.version, dataset };
}
