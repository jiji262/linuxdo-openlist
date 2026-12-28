import type { IncomingMessage, ServerResponse } from "node:http";
import { neon } from "@neondatabase/serverless";
import { refreshSnapshots } from "../../server/snapshot-store.mjs";
import { persistTopics, refreshStats } from "../../server/sync-db.mjs";

const SOURCE_URL = "https://linux.do/tag/2234-tag/2234";
const TAG_JSON_URLS = [
  "https://linux.do/tag/2234-tag/2234.json?page=0",
  "https://linux.do/tag/2234-tag/2234.json?page=1",
];

function huggingFaceRepo(parts: string[]) {
  const idx = ["spaces", "datasets", "models"].includes(parts[0]) ? 1 : 0;
  if (parts.length < idx + 2) return null;
  const prefix = idx === 1 ? `${parts[0]}/` : "";
  const slug = `${parts[idx]}/${parts[idx + 1]}`;
  return { url: `https://huggingface.co/${prefix}${slug}`, slug, host: "huggingface" };
}

function normalizeRepo(rawUrl: string | null | undefined) {
  if (!rawUrl) return null;
  const cleaned = rawUrl.trim().replace(/[),.;'"\]>]+$/, "");
  try {
    const u = new URL(cleaned);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const parts = u.pathname.split("/").filter(Boolean);
    if (
      ["github.com", "gitee.com", "gitlab.com", "codeberg.org"].includes(host) &&
      parts.length >= 2
    ) {
      const owner = parts[0];
      const repo = parts[1].replace(/\.git$/i, "");
      const hostMap: Record<string, string> = {
        "github.com": "github",
        "gitee.com": "gitee",
        "gitlab.com": "gitlab",
        "codeberg.org": "codeberg",
      };
      return {
        url: `https://${host}/${owner}/${repo}`,
        slug: `${owner}/${repo}`,
        host: hostMap[host] || "other",
      };
    }
    if (host === "huggingface.co") return huggingFaceRepo(parts);
    if (host === "greasyfork.org") {
      return { url: cleaned.split("?")[0], slug: "greasyfork-script", host: "greasyfork" };
    }
  } catch {
    return null;
  }
  return null;
}

function extractRepoFromText(text: string) {
  const re =
    /https?:\/\/(?:www\.)?(?:github\.com|gitee\.com|gitlab\.com|codeberg\.org|huggingface\.co|greasyfork\.org)\/[^\s)<>"'\]]+/gi;
  const matches = text.match(re) || [];
  for (const m of matches) {
    const norm = normalizeRepo(m);
    if (norm) return norm;
  }
  return null;
}

function cleanProjectName(title: string, repoSlug: string | null): string {
  if (repoSlug && !repoSlug.includes("greasyfork")) {
    const repoName = repoSlug.split("/").pop() || "";
    if (repoName && repoName.length >= 2) return repoName;
  }
  const stripped = title
    .replace(/^[\[【(（][^\]】)）]{1,14}[\]】)）]\s*/g, "")
    .replace(/^(?:开源自荐|开源分享|开源项目|开源推广|自荐|分享|发布)\s*[:：\-—|｜]?\s*/i, "")
    .split(/\s*[-—–:：|｜,，。！!]\s*/)[0]
    .trim();
  return stripped.slice(0, 42) || title.slice(0, 42);
}

function inferCategory(title: string, summary: string, tags: string[]): string {
  const text = `${title} ${summary} ${tags.join(" ")}`.toLowerCase();
  if (
    /(ai|llm|gpt|claude|gemini|deepseek|openai|mcp|agent|rag|ollama|chat|大模型|智能体|提示词|翻译|语音|tts|ocr)/.test(
      text
    )
  ) {
    return "AI 与 Agent";
  }
  if (/(油猴|tampermonkey|userscript|greasyfork|插件|扩展|extension|chrome|browser|脚本)/.test(text)) {
    return "脚本与扩展";
  }
  if (/(docker|nas|面板|监控|代理|节点|服务器|运维|部署|自托管|self-host|ssh|cloudflare|alist|openwrt|k8s|nginx)/.test(text)) {
    return "运维与自托管";
  }
  if (/(音乐|视频|播放器|小说|漫画|阅读|壁纸|相册|tv|iptv|bilibili|b站|youtube|播客|字幕|下载器)/.test(text)) {
    return "影音与阅读";
  }
  if (/(桌面|客户端|macos|windows|android|ios|flutter|tauri|electron|swift|apk|exe|输入法|截图|剪贴板)/.test(text)) {
    return "桌面与移动";
  }
  if (/(cli|sdk|api|终端|编辑器|vscode|git|markdown|数据库|框架|组件|cursor|codex|开发)/.test(text)) {
    return "开发与效率";
  }
  if (/(网站|web|next\.js|react|vue|导航|博客|图床|短链|面板|看板|邮箱|书签|rss)/.test(text)) {
    return "Web 与应用";
  }
  return "社区与综合";
}

function buildRequestHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36",
  };
  if (process.env.LINUXDO_COOKIE) {
    headers.Cookie = process.env.LINUXDO_COOKIE;
  }
  if (process.env.LINUXDO_USER_API_KEY) {
    headers["User-Api-Key"] = process.env.LINUXDO_USER_API_KEY;
  }
  return headers;
}

type Sql = ReturnType<typeof neon<false, false>>;
type Topic = Record<string, any>;
const rawTopicLimit = 12;
const summaryLength = 260;

function authorOf(u: Topic) {
  const avatar = typeof u.avatar_template === "string" ? u.avatar_template : "";
  const url = avatar.startsWith("http") ? avatar : `https://linux.do${avatar}`;
  return { username: u.username, name: u.name || u.username, avatar: avatar ? url.replace("{size}", "96") : null };
}

async function readPages(fetchPage: typeof fetch) {
  const fetchedTopics: Topic[] = [];
  const userMap = new Map<number, ReturnType<typeof authorOf>>();
  for (const pageUrl of TAG_JSON_URLS) {
    const resp = await fetchPage(pageUrl);
    if (!resp.ok) return { status: resp.status, fetchedTopics, userMap };
    const data = await resp.json() as Record<string, any>;
    for (const u of data.users || []) userMap.set(u.id, authorOf(u));
    fetchedTopics.push(...(data.topic_list?.topics || []));
  }
  return { status: 0, fetchedTopics, userMap };
}

async function topicBody(t: Topic, index: number, fetchPage: typeof fetch) {
  const excerpt = String(t.excerpt || "");
  if (index >= rawTopicLimit) return excerpt;
  try {
    const resp = await fetchPage(`https://linux.do/raw/${Number(t.id)}/1`);
    return resp.ok ? await resp.text() : excerpt;
  } catch {
    return excerpt;
  }
}

function describeTopic(topic: Topic, rawBody: string, userMap: Map<number, ReturnType<typeof authorOf>>) {
  const { t, tags } = topic;
  const posterId = t.posters?.[0]?.user_id;
  const author = (posterId && userMap.get(posterId)) || {
    username: "linuxdo_member",
    name: "社区成员",
    avatar: null,
  };
  const repoInfo = extractRepoFromText(`${t.title}\n${rawBody}`);
  const pName = cleanProjectName(t.title, repoInfo?.slug || null);
  const cleanSummary =
    rawBody
      .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[#>*`~_]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, summaryLength) || t.title;
  const category = inferCategory(t.title, cleanSummary, tags);
  return { repoInfo, pName, cleanSummary, author, category };
}

async function skipPage(sql: Sql, status: number, fetched: number) {
  const message = `Upstream linux.do returned HTTP ${status} (Cloudflare Turnstile may require LINUXDO_COOKIE in Vercel Env)`;
  await sql`
    INSERT INTO sync_runs (trigger_source, status, fetched_topics, new_posts, updated_projects, message)
    VALUES ('vercel-cron', 'skipped_cf', ${fetched}, 0, 0, ${message})
  `;
  return { ok: false, status: "skipped_cf", message };
}

export async function runSync(sql: Sql, request = fetch) {
  const headers = buildRequestHeaders();
  const fetchPage: typeof fetch = url => request(url, { headers });
  const { fetchedTopics, userMap, status } = await readPages(fetchPage);
  if (status) return skipPage(sql, status, fetchedTopics.length);
  if (!fetchedTopics.length) {
    return { ok: true, fetched: 0, newPosts: 0, updatedProjects: 0, snapshot: await refreshSnapshots(sql) };
  }

  const counts = await persistTopics(sql, fetchedTopics, async (topic: Topic, index: number) => {
    const raw = await topicBody(topic.t, index, fetchPage);
    return describeTopic(topic, raw, userMap);
  });
  await refreshStats(sql, SOURCE_URL);
  const snapshot = await refreshSnapshots(sql);
  await sql`
    INSERT INTO sync_runs (trigger_source, status, fetched_topics, new_posts, updated_projects, message)
    VALUES ('vercel-cron', 'success', ${fetchedTopics.length}, ${counts.newPosts}, ${counts.updatedProjects},
      ${"同步完成，已发布压缩快照 " + snapshot.updatedAt})
  `;
  return { ok: true, fetchedTopics: fetchedTopics.length, ...counts, snapshot };
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  // Protect cron endpoint when CRON_SECRET is set on Vercel
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.authorization;
    if (authHeader !== `Bearer ${cronSecret}`) {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }
  }

  const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!dbUrl) {
    res.statusCode = 503;
    res.end(JSON.stringify({ error: "DATABASE_URL not configured" }));
    return;
  }

  const sql = neon(dbUrl);
  try {
    const result = await runSync(sql);
    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    try {
      await sql`
        INSERT INTO sync_runs (trigger_source, status, fetched_topics, new_posts, updated_projects, message)
        VALUES ('vercel-cron', 'error', 0, 0, 0, ${message})
      `;
    } catch {
      // ignore logging error
    }
    res.statusCode = 500;
    res.end(JSON.stringify({ ok: false, error: message }));
  }
}
