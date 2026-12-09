import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { filterProjects, directoryHref, projectAt } from "../src/utils/catalog.ts";

const { items } = JSON.parse(readFileSync(new URL("../public/data/projects.json", import.meta.url)));
const history = items.find((p) => p.posts?.some((t) => t.createdAt.slice(0, 7) !== p.createdAt.slice(0, 7)));
test("月份入口包括当月发过更新的项目，旧帖也能定位到同一档案", () => {
  const post = history.posts.find((t) => t.createdAt.slice(0, 7) !== history.createdAt.slice(0, 7));
  assert.equal(projectAt(items, String(post.id)).id, history.id);
  assert.deepEqual(filterProjects([history], new URLSearchParams({ month: post.createdAt.slice(0, 7) })), [
    history,
  ]);
});
test("组合条件可通过目录 URL 往返，改条件后回到第一页", () => {
  const base = new URLSearchParams({ page: "9", repo: "1", view: "grid" });
  const href = directoryHref(base, { q: history.repoSlug, multi: "1" });
  const params = new URL(href, "https://example.org").searchParams;
  assert.equal(params.has("page"), false);
  assert.equal(params.get("view"), "grid");
  assert.ok(filterProjects(items, params).some((p) => p.id === history.id));
  assert.ok(filterProjects(items, params).every((p) => p.repoUrl && p.postCount > 1));
});
