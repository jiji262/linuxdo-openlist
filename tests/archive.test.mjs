import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { filterProjects, projectId } from "../src/utils/catalog.ts";

const data = JSON.parse(readFileSync(new URL("../public/data/projects.json", import.meta.url)));
const merged = data.items.find(p => p.posts?.length >= 3);

test("按 UTC 统计帖子和去重项目，按月、标签、作者进入检索时数量一致", async () => {
  const { archiveFor } = await import("../src/utils/archive.ts");
  const items = [
    {
      ...merged,
      createdAt: "2026-12-25T00:00:00Z", tags: ["样例"], postCount: 3,
      posts: ["2026-11-30T23:59:00Z", "2026-12-01T00:00:00Z", "2026-12-25T00:00:00Z"]
        .map((createdAt, i) => ({ ...merged.posts[i], createdAt })),
    },
    { ...merged, id: 88, posts: undefined, postCount: 1, tags: ["样例"], createdAt: "2026-12-02T00:00:00Z" },
  ];
  const archive = archiveFor(items);
  assert.deepEqual(archive.months, [
    { month: "2026-11", count: 1, projects: 1 },
    { month: "2026-12", count: 3, projects: 2 },
  ]);
  assert.deepEqual(archive.tags, [["样例", 2]]);
  assert.deepEqual(archive.authors, [[merged.author.username, 2]]);
  for (const m of archive.months) {
    const count = filterProjects(items, new URLSearchParams({ month: m.month })).length;
    assert.equal(m.projects, count);
  }
});

test("对比地址支持新旧帖子去重、保持顺序、忽略失效项且最多三项", async () => {
  const { shortlist, compareHref } = await import("../src/utils/comparison.ts");
  const others = data.items.filter(p => p.postCount === 1).slice(0, 3);
  const ids = [merged.id, merged.posts[1].id, -1, ...others.map(p => p.id)];
  const result = shortlist(data.items, ids);
  assert.deepEqual(result.map(p => p.id), [merged.id, others[0].id, others[1].id]);
  const stable = projectId(merged);
  assert.equal(compareHref(result), "/compare?ids=" + [stable, others[0].id, others[1].id].join(","));
  assert.equal(compareHref([]), "/compare");
});

test("只看差异依据当前显示的两个项目，未收录不代表不支持", async () => {
  const { comparisonRows } = await import("../src/utils/comparison.ts");
  const one = { ...merged, name: "A", title: "Windows 截图 OCR", summary: "", posts: undefined };
  const two = { ...one, name: "B", title: "Windows 截图 OCR 长截图" };
  const rows = comparisonRows([one, two], true).flatMap(group => group.rows);
  assert.equal(rows.some(row => row.label === "提及平台"), false);
  assert.equal(rows.some(row => row.label === "OCR"), false);
  assert.deepEqual(rows.find(row => row.label === "长截图").values, ["未提及", "有提及"]);
  const same = comparisonRows([two, { ...two }], true);
  assert.deepEqual(same, []);
});

test("列表、详情与 UTC 月份使用同一日期边界", async () => {
  const { formatDateTime, formatShortDate } = await import("../src/utils/format.ts");
  const value = "2026-11-30T23:59:00.000Z";
  assert.equal(formatDateTime(value), "2026.11.30 23:59");
  assert.equal(formatShortDate(value), "2026.11.30");
});

test("从分享链接初始化选择，限制无效编号，编辑时保留差异开关", async () => {
  const { readComparison, selectionHref } = await import("../src/utils/comparison.ts");
  const params = new URLSearchParams("ids=10,20,0,10,bad,-1,1e3,30&diff=1");
  assert.deepEqual(readComparison(params), [10, 20, 30]);
  assert.deepEqual(readComparison(new URLSearchParams()), []);
  assert.equal(selectionHref([10, 30], { only: true }), "/compare?ids=10,30&diff=1");
  assert.equal(selectionHref([10], { only: true }), "/compare?ids=10");
  assert.equal(selectionHref([], { only: true }), "/compare");
});

test("异常接口数据会触发回退，完整和首批归档都能识别", async () => {
  const { readable } = await import("../src/utils/archive.ts");
  const initial = JSON.parse(readFileSync(new URL("../public/data/initial.json", import.meta.url)));
  assert.equal(readable(data), true);
  assert.equal(readable(initial), true);
  assert.equal(readable({ items: [], stats: { monthlyCounts: [] } }), false);
  assert.equal(readable({ ...data, items: [{ ...data.items[0], author: null }] }), false);
  assert.equal(readable({ ...data, updatedAt: "未知" }), false);
});

test("手机对比第三项的分享链接可以恢复，第三项移除后改回双项", async () => {
  const { selectionHref, comparisonView } = await import("../src/utils/comparison.ts");
  const view = comparisonView(new URLSearchParams("diff=1&pair=3"));
  assert.deepEqual(view, { only: true, third: true });
  assert.equal(selectionHref([10, 20, 30], view), "/compare?ids=10,20,30&diff=1&pair=3");
  assert.equal(selectionHref([10, 20], view), "/compare?ids=10,20&diff=1");
});

test("拒绝目录、统计与对比无法处理的嵌套字段", async () => {
  const { readable } = await import("../src/utils/archive.ts");
  const malformed = [
    { firstCreatedAt: undefined }, { tags: [null] }, { posts: [null] }, { posts: [{}] },
    { extraRepos: [null] }, { repoSlug: 4 }, { bumpedAt: undefined }, { topicUrl: null },
  ];
  for (const changes of malformed) {
    assert.equal(readable({ ...data, items: [{ ...merged, ...changes }] }), false, Object.keys(changes)[0]);
  }
});
