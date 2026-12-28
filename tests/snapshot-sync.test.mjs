import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { brotliDecompressSync } from "node:zlib";
import { runSync } from "../api/cron/sync.ts";

const sample = JSON.parse(readFileSync(new URL("../public/data/projects.json", import.meta.url)));
const project = sample.items.find(p => p.postCount === 1);
const meta = {
  updated_at: sample.updatedAt, version: sample.updatedAt,
  stats: { ...sample.stats, totalProjects: 1, totalTopics: 1 },
};
const emptyPage = async () => Response.json({ users: [], topic_list: { topics: [] } });

function archive(accepted) {
  const sql = async () => accepted ? [{ revision: meta.version }] : [];
  sql.query = () => ({});
  sql.transaction = async () => [[meta], [project]];
  return sql;
}

test("日常增量同步先更新统计，再发布包含新互动数据的快照，最后记成功", async () => {
  const events = [];
  const updated = { ...project, likes: project.likes + 1 };
  const sql = async (parts, ...values) => {
    const query = parts.join(" ").replace(/\s+/g, " ");
    if (query.includes("SELECT topic_id::bigint")) return [{ topic_id: project.id, project_key: project.projectKey }];
    if (query.includes("SELECT topic_id::int")) return [updated];
    if (query.includes("AS total_projects")) return [{ total_projects: 1, total_topics: 1 }];
    if (query.includes("INSERT INTO site_stats")) events.push("stats");
    if (query.includes("INSERT INTO public.project_snapshots")) {
      const [, , , fullBr] = values;
      const data = JSON.parse(brotliDecompressSync(Buffer.from(fullBr, "base64")));
      assert.equal(data.items[0].likes, updated.likes);
      events.push("snapshot");
      return [{ revision: meta.version }];
    }
    if (query.includes("INSERT INTO sync_runs") && query.includes("'success'")) events.push("success");
    return [];
  };
  sql.query = () => ({});
  sql.transaction = async () => [[meta], [updated]];
  const topic = { id: project.id, title: project.title, like_count: updated.likes };
  const pages = [[topic], []];
  const result = await runSync(sql, async () => Response.json({ topic_list: { topics: pages.shift() } }));
  assert.deepEqual(events, ["stats", "snapshot", "success"]);
  assert.equal(result.updatedProjects, 1);
  assert.equal(result.newPosts, 0);
});

test("每日任务没有新帖子也能补建快照，返回的是已发布的版本和压缩体积", async () => {
  const result = await runSync(archive(true), emptyPage);
  assert.equal(result.ok, true);
  assert.equal(result.newPosts, 0);
  assert.equal(result.snapshot.projects, 1);
  assert.equal(result.snapshot.updatedAt, sample.updatedAt);
  assert.ok(result.snapshot.brBytes > 0 && result.snapshot.gzipBytes > 0);
});

test("生成过程中有新版本发布时，旧任务不能把发布失败记为成功", async () => {
  await assert.rejects(runSync(archive(false), emptyPage), /旧快照/);
});

test("上游分页中途失败时不发布不完整归档", async () => {
  const pages = [Response.json({ topic_list: { topics: [{ id: 100 }] } }), new Response(null, { status: 503 })];
  const result = await runSync(async () => [], async () => pages.shift());
  assert.equal(result.ok, false);
  assert.equal(result.status, "skipped_cf");
  assert.equal(result.snapshot, undefined);
});

test("初始化脚本在缺少数据库连接时立即退出，不执行同步", async () => {
  const { spawnSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const file = fileURLToPath(new URL("../scripts/build-snapshots.mjs", import.meta.url));
  const check = spawnSync(process.execPath, [file], { encoding: "utf8", env: {} });
  assert.equal(check.status, 1);
  assert.match(check.stderr, /DATABASE_URL/);
});

test("本地同步收到服务端失败状态时返回非零退出码，避免将快照发布失败视为成功", async () => {
  const { spawnSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const file = fileURLToPath(new URL("../scripts/sync-linuxdo.mjs", import.meta.url));
  const check = spawnSync(process.execPath, [file], { encoding: "utf8", env: {} });
  assert.equal(check.status, 1);
  assert.match(check.stdout, /HTTP 503/);
});
