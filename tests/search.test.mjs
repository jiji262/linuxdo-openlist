import test from "node:test";
import assert from "node:assert/strict";
import { filterProjects } from "../src/utils/catalog.ts";

const base = {
  id: 11, name: "Snap", title: "截图工具", summary: "识别图中字符",
  createdAt: "2026-11-20T16:00:00.000Z", firstCreatedAt: "2026-11-01T00:00:00.000Z",
  author: { username: "Wen", name: "文" }, category: "桌面与移动", tags: ["开源"],
  postCount: 2, likes: 3, replies: 4, views: 100, repoSlug: "wen/snap",
  repoUrl: "https://github.com/wen/snap", demoUrl: "https://example.org/demo",
  posts: [
    { id: 11, title: "截图工具", createdAt: "2026-11-20T16:00:00.000Z" },
    { id: 7, title: "在 Windows 里做 OCR，支持滚动截图", createdAt: "2026-11-01T00:00:00.000Z" },
  ],
};
const secondary = {
  ...base, id: 15, name: "Note", title: "记录笔记", likes: 80, repoSlug: null, repoUrl: null,
  author: { username: "reader", name: "阅读" },
  summary: "截图后使用 OCR 录入笔记", posts: undefined, postCount: 1, demoUrl: null,
};
const query = (params) => filterProjects([secondary, base], new URLSearchParams(params)).map(p => p.id);

test("多个词可分布在不同字段，忽略大小写、空白和重复词，并要求全部出现", () => {
  assert.deepEqual(query({ q: "   WEN  截图\tocr   ocr " }), [11]);
  assert.deepEqual(query({ q: "截图 OCR 缺少的词" }), []);
});

test("默认按命中位置排序，显式排序优先，搜索范围能区分关联标题和摘要", () => {
  const q = "截图 OCR";
  assert.deepEqual(query({ q }), [11, 15]);
  assert.deepEqual(query({ q, sort: "likes" }), [15, 11]);
  assert.deepEqual(query({ q, scope: "title" }), [11]);
  assert.deepEqual(query({ q: "snap", scope: "author" }), []);
  assert.deepEqual(query({ q: "snap", scope: "project" }), [11]);
  assert.deepEqual(query({ q: "文", scope: "author" }), [11]);
});

test("多个词组合时，单个词碰巧出现在名称里不能压过标题命中且有仓库的项目", () => {
  const other = { ...secondary, name: "OCRis", title: "截图 OCR 翻译" };
  const result = filterProjects([other, base], new URLSearchParams({ q: "截图 OCR" }));
  assert.deepEqual(result.map(p => p.id), [11, 15]);
});

test("平台、功能与演示筛选都依据归档内容，能组合查旧帖中的线索", () => {
  assert.deepEqual(query({ platform: "Windows", skill: "长截图" }), [11]);
  assert.deepEqual(query({ platform: "macOS" }), []);
  assert.deepEqual(query({ demo: "1" }), [11]);
  assert.deepEqual(query({ skill: "OCR", multi: "1", repo: "1" }), [11]);
});

test("对比表可定位到提及该功能的原帖，摘要匹配不误标为最新发帖", async () => {
  const clues = await import("../src/utils/clues.ts");
  assert.equal(clues.evidence(base, "长截图")?.post?.id, 7);
  assert.equal(clues.evidence(base, "长截图")?.keyword, "滚动截图");
  assert.equal(clues.evidence(secondary, "OCR")?.post, undefined);
  assert.match(clues.evidence(secondary, "OCR").text, /录入笔记/);
  assert.equal(clues.evidence(secondary, "录屏"), null);
  const linuxDo = { ...secondary, summary: "LINUX DO 社区，未提及平台" };
  assert.deepEqual(clues.clues(linuxDo).platforms, []);
});

test("展示名沿用标题中的大小写，卡片去掉推广前缀和重复项目名，不凭空补简介", async () => {
  const { projectName, introduction } = await import("../src/utils/presentation.ts");
  const p = { ...base, name: "snap", title: "【开源推广】Snap：轻量的截图工具", summary: "" };
  assert.equal(projectName(p), "Snap");
  assert.equal(introduction({ ...p, summary: p.title }), "轻量的截图工具");
  assert.equal(introduction({ ...p, title: "Snap", summary: "Snap" }), "");
  assert.equal(introduction({ ...p, title:"Snap", summary:"一个能提取文字的截图工具" }),"一个能提取文字的截图工具");
});

test("插画按标题匹配，无效的推广前缀和仓库页尾不进入用途说明", async () => {
  const { introduction, illustration } = await import("../src/utils/presentation.ts");
  const snip = {
    ...base, name: "AirSnip", title: "AirSnip v0.8.0-beta.1（OCR · 预发布）",
    summary: "项目介绍，后台占用截图: 项目地址: AirSnip 轻截：Windows 截图标注工具 · GitHub 更新内容:",
  };
  assert.equal(illustration(snip), 0);
  assert.equal(introduction(snip), "轻截：Windows 截图标注工具");
  assert.equal(introduction({ ...base, title: "[开源自荐] Snap：截图与文字识别工具" }), "截图与文字识别工具");
});
