// 原有入库、合并及统计口径保持不变。只有统计更新完成才能生成新快照。
async function projectKey(sql, { repoInfo, author, pName }) {
  let targetProjectKey = repoInfo
    ? `repo:${repoInfo.url.toLowerCase()}`
    : `name:${author.username.toLowerCase()}:${pName.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, "")}`;

  if (repoInfo) {
    const existingByRepo = await sql`
      SELECT project_key FROM projects WHERE lower(repo_url) = ${repoInfo.url.toLowerCase()} LIMIT 1
    `;
    if (existingByRepo[0]?.project_key) {
      targetProjectKey = String(existingByRepo[0].project_key);
    }
  } else {
    const existingByAuthorName = await sql`
      SELECT project_key FROM projects
      WHERE author->>'username' = ${author.username}
        AND lower(name) = ${pName.toLowerCase()}
      LIMIT 1
    `;
    if (existingByAuthorName[0]?.project_key) {
      targetProjectKey = String(existingByAuthorName[0].project_key);
    }
  }
  return targetProjectKey;
}

async function insertProject(sql, topic, details) {
  const { t, topicId, topicUrl, likes, views, replies, createdAt, bumpedAt, tags } = topic;
  const { pName, cleanSummary, repoInfo, category, author } = details;
  const targetProjectKey = await projectKey(sql, details);
  await sql`
    INSERT INTO projects (
      project_key, id, name, title, summary, repo_url, repo_slug, repo_host,
      extra_repos, demo_url, topic_url, created_at, first_created_at, bumped_at,
      category, tags, author, likes, views, replies, image, post_count, posts
    )
    VALUES (
      ${targetProjectKey}, ${topicId}, ${pName}, ${t.title}, ${cleanSummary},
      ${repoInfo?.url || null}, ${repoInfo?.slug || null}, ${repoInfo?.host || null},
      '[]'::jsonb, null, ${topicUrl},
      ${createdAt}::timestamptz, ${createdAt}::timestamptz, ${bumpedAt}::timestamptz,
      ${category}, ${JSON.stringify(tags)}::jsonb, ${JSON.stringify(author)}::jsonb,
      ${likes}, ${views}, ${replies}, ${t.image_url || null}, 1, null
    )
    ON CONFLICT (project_key) DO UPDATE SET
      id = GREATEST(projects.id, EXCLUDED.id),
      title = CASE WHEN EXCLUDED.created_at >= projects.created_at THEN EXCLUDED.title ELSE projects.title END,
      topic_url = CASE WHEN EXCLUDED.created_at >= projects.created_at THEN EXCLUDED.topic_url ELSE projects.topic_url END,
      created_at = GREATEST(projects.created_at, EXCLUDED.created_at),
      first_created_at = LEAST(projects.first_created_at, EXCLUDED.first_created_at),
      bumped_at = GREATEST(projects.bumped_at, EXCLUDED.bumped_at),
      repo_url = COALESCE(projects.repo_url, EXCLUDED.repo_url),
      repo_slug = COALESCE(projects.repo_slug, EXCLUDED.repo_slug),
      repo_host = COALESCE(projects.repo_host, EXCLUDED.repo_host),
      image = COALESCE(projects.image, EXCLUDED.image)
  `;
  await sql`
    INSERT INTO project_posts (
      topic_id, project_key, title, topic_url, repo_url, created_at, likes, views, replies, author_username
    )
    VALUES (
      ${topicId}, ${targetProjectKey}, ${t.title}, ${topicUrl}, ${repoInfo?.url || null},
      ${createdAt}::timestamptz, ${likes}, ${views}, ${replies}, ${author.username}
    )
    ON CONFLICT (topic_id) DO UPDATE SET
      likes = EXCLUDED.likes,
      views = EXCLUDED.views,
      replies = EXCLUDED.replies
  `;
  return targetProjectKey;
}

async function updateTimeline(sql, pKey) {
  const postList = await sql`
    SELECT
      topic_id::int AS id,
      title,
      topic_url AS "topicUrl",
      created_at AS "createdAt",
      likes,
      views,
      replies,
      author_username AS "authorUsername"
    FROM project_posts
    WHERE project_key = ${pKey}
    ORDER BY created_at DESC
  `;

  const postCount = postList.length;
  if (postCount === 0) return;

  const sumLikes = postList.reduce((acc, r) => acc + Number(r.likes || 0), 0);
  const sumViews = postList.reduce((acc, r) => acc + Number(r.views || 0), 0);
  const sumReplies = postList.reduce((acc, r) => acc + Number(r.replies || 0), 0);
  const postsJson =
    postCount > 1
      ? JSON.stringify(
          postList.map((p) => ({
            ...p,
            createdAt: p.createdAt instanceof Date ? p.createdAt.toISOString() : p.createdAt,
          }))
        )
      : null;

  await sql`
    UPDATE projects
    SET
      post_count = ${postCount},
      likes = ${sumLikes},
      views = ${sumViews},
      replies = ${sumReplies},
      posts = ${postsJson}::jsonb
    WHERE project_key = ${pKey}
  `;
}

export async function refreshStats(sql, sourceUrl) {
  const aggRows = await sql`
    SELECT
      (SELECT COUNT(*)::int FROM projects) AS total_projects,
      (SELECT COUNT(*)::int FROM project_posts) AS total_topics,
      (
        SELECT COALESCE(jsonb_agg(to_jsonb(m) ORDER BY m.month), '[]'::jsonb)
        FROM (
          SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM') AS month,
                 COUNT(*)::int AS count,
                 COUNT(repo_url)::int AS "withRepo"
          FROM project_posts
          GROUP BY 1
        ) AS m
      ) AS monthly_counts,
      (SELECT COUNT(*)::int FROM projects WHERE post_count > 1) AS multi_post_projects,
      (SELECT COUNT(*)::int FROM projects WHERE repo_url IS NOT NULL) AS with_repo_count,
      (SELECT COUNT(DISTINCT lower(repo_url))::int FROM projects WHERE repo_url IS NOT NULL) AS unique_repos_count,
      (SELECT COALESCE(SUM(likes), 0)::bigint FROM projects) AS total_likes,
      (SELECT COALESCE(SUM(views), 0)::bigint FROM projects) AS total_views,
      (SELECT COUNT(DISTINCT author->>'username')::int FROM projects) AS total_authors
  `;
  const agg = aggRows[0];
  const currentStatsRows = await sql`SELECT stats FROM site_stats WHERE id = 1 LIMIT 1`;
  const prevStats = (currentStatsRows[0]?.stats || {});

  const nextStats = {
    ...prevStats,
    monthlyCounts: agg.monthly_counts,
    totalProjects: Number(agg.total_projects),
    totalTopics: Number(agg.total_topics),
    mergedDuplicatePosts: Math.max(0, Number(agg.total_topics) - Number(agg.total_projects)),
    multiPostProjectsCount: Number(agg.multi_post_projects),
    withRepoCount: Number(agg.with_repo_count),
    uniqueReposCount: Number(agg.unique_repos_count),
    totalLikes: Number(agg.total_likes),
    totalViews: Number(agg.total_views),
    totalAuthors: Number(agg.total_authors),
  };

  await sql`
    INSERT INTO site_stats (id, updated_at, source_url, stats)
    VALUES (1, NOW(), ${sourceUrl}, ${JSON.stringify(nextStats)}::jsonb)
    ON CONFLICT (id) DO UPDATE SET
      updated_at = NOW(),
      stats = EXCLUDED.stats
  `;
}

function topicFields(t) {
  const topicId = Number(t.id);
  const topicUrl = `https://linux.do/t/topic/${topicId}`;
  const likes = Number(t.like_count || 0);
  const views = Number(t.views || 0);
  const replies = Math.max(0, Number(t.posts_count || 1) - 1);
  const createdAt = t.created_at || new Date().toISOString();
  const bumpedAt = t.bumped_at || createdAt;
  const tags = (Array.isArray(t.tags) ? t.tags : [])
    .map((tg) => (typeof tg === "string" ? tg : tg?.name))
    .filter((tg) => tg && tg !== "开源推广");
  return { t, topicId, topicUrl, likes, views, replies, createdAt, bumpedAt, tags };
}

export async function persistTopics(sql, fetchedTopics, describe) {
  const topicIds = fetchedTopics.map((t) => Number(t.id));
  const existingPostRows = await sql`
    SELECT topic_id::bigint AS topic_id, project_key
    FROM project_posts
    WHERE topic_id = ANY(${topicIds})
  `;
  const existingPostMap = new Map(
    existingPostRows.map((r) => [Number(r.topic_id), String(r.project_key)])
  );

  let newPostsCount = 0;
  const touchedProjectKeys = new Set();
  for (const t of fetchedTopics) {
    const topic = topicFields(t);
    const { topicId, likes, views, replies } = topic;
    if (existingPostMap.has(topicId)) {
      const pKey = existingPostMap.get(topicId);
      await sql`
        UPDATE project_posts
        SET likes = ${likes}, views = ${views}, replies = ${replies}, title = ${t.title}
        WHERE topic_id = ${topicId}
      `;
      touchedProjectKeys.add(pKey);
      continue;
    }
    const details = await describe(topic, newPostsCount);
    touchedProjectKeys.add(await insertProject(sql, topic, details));
    newPostsCount++;
  }
  for (const key of touchedProjectKeys) await updateTimeline(sql, key);
  return { newPosts: newPostsCount, updatedProjects: touchedProjectKeys.size };
}
