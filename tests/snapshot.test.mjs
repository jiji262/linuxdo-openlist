import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { readable } from "../src/utils/archive.ts";

const source = JSON.parse(readFileSync(new URL("../public/data/projects.json", import.meta.url)));
const example = source.items.find(p => !p.posts && p.postCount === 1);

function fixture() {
  const items = Array.from({ length: 100 }, (_, i) => ({
    ...example, id: i + 1, projectKey: "test-" + i, likes: i,
    createdAt: new Date(Date.UTC(2026, 10, 30) - i * 86400000).toISOString(),
    repoUrl: i === 99 ? null : "https://github.com/example/project-" + i,
  }));
  return {
    updatedAt: source.updatedAt, sourceUrl: source.sourceUrl, dataSource: "neon-postgres",
    stats: { ...source.stats, totalProjects: items.length, totalTopics: items.length }, items,
  };
}

test("同一版归档生成首批和全量两份快照，Brotli 与 gzip 解压后保留原始数据", async () => {
  const { buildSnapshots } = await import("../server/snapshots.mjs");
  const dataset = fixture();
  const original = JSON.stringify(dataset);
  const pair = await buildSnapshots(dataset);
  for (const [encoding, decode] of [["br", brotliDecompressSync], ["gzip", gunzipSync]]) {
    assert.equal(decode(pair.full[encoding]).toString(), original);
    const first = JSON.parse(decode(pair.initial[encoding]));
    assert.deepEqual(Object.keys(first), ["updatedAt", "sourceUrl", "dataSource", "isPartial", "stats", "items"]);
    assert.equal(readable(first), true);
    assert.equal(first.updatedAt, dataset.updatedAt);
    assert.equal(first.isPartial, true);
    assert.deepEqual(first.stats, dataset.stats);
    assert.deepEqual(first.items, [...dataset.items.slice(0, 72), ...dataset.items.slice(83, 99)]);
  }
});

test("拒绝空归档、局部数据、缺帖或重复项目，避免覆盖上一版快照", async () => {
  const { buildSnapshots } = await import("../server/snapshots.mjs");
  const data = fixture();
  const invalid = [
    { ...data, items: [] }, { ...data, isPartial: true }, { ...data, updatedAt: "invalid" },
    { ...data, items: data.items.slice(1) },
    { ...data, items: [data.items[1], ...data.items.slice(1)] },
    { ...data, stats: { ...data.stats, totalTopics: 101 } },
    { ...data, items: [{ ...data.items[0], postCount: 2 }, ...data.items.slice(1)] },
  ];
  for (const dataset of invalid) await assert.rejects(buildSnapshots(dataset), /归档/);
});

test("新帖与热门项目重叠时只保留一次，旧帖链接和时间线不丢失", async () => {
  const { buildSnapshots } = await import("../server/snapshots.mjs");
  const data = fixture();
  data.items[0] = { ...source.items.find(p => p.posts?.length >= 2), likes: 1000 };
  data.stats.totalTopics += data.items[0].posts.length - 1;
  const { initial } = await buildSnapshots(data);
  const result = JSON.parse(gunzipSync(initial.gzip));
  assert.equal(result.items.length, 87);
  assert.deepEqual(result.items[0].posts, data.items[0].posts);
});

test("读取归档时保留数据库的微秒版本，前端继续收到原来的毫秒日期与可选字段", async () => {
  const { readArchive } = await import("../server/archive.mjs");
  const data = fixture();
  const version = "2026-12-28 02:27:13.159511+00";
  const updatedAt = "2026-12-28T02:27:13.159Z";
  const stats = { ...data.stats, totalProjects: 1, totalTopics: 1 };
  const meta = { version, updated_at: new Date(updatedAt), source_url: data.sourceUrl, stats };
  const input = { ...data.items[0], id: "9", likes: "12", extraRepos: [], posts: null, demoUrl: null };
  const sql = { query: () => ({}), transaction: async () => [[meta], [input]] };
  const result = await readArchive(sql, true);
  assert.equal(result.version, version);
  assert.equal(result.dataset.updatedAt, updatedAt);
  assert.equal(result.dataset.isPartial, true);
  assert.equal(result.dataset.items[0].id, 9);
  assert.equal(result.dataset.items[0].likes, 12);
  assert.equal("extraRepos" in result.dataset.items[0], false);
  assert.equal("posts" in result.dataset.items[0], false);
  assert.equal("demoUrl" in result.dataset.items[0], false);
  assert.equal(readable(result.dataset), true);
});
