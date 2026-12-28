import { readable } from "../src/utils/archive.ts";
import { filterProjects, PAGE_SIZE, suggestions } from "../src/utils/catalog.ts";

// 首页和检索页共用排序、分词及关联帖子规则。保留原始顺序，避免同分项目跳动。
export function homeDataset(data) {
  if (!readable(data) || data.isPartial || !data.items.length || data.items.length !== data.stats.totalProjects) {
    throw Error("首页需要完整归档");
  }
  const search = q => filterProjects(data.items, new URLSearchParams({ q }), Date.parse(data.updatedAt));
  const selected = new Set([...search("").slice(0, PAGE_SIZE), ...suggestions.flatMap(search)]);
  return { ...data, isPartial: true, items: data.items.filter(item => selected.has(item)) };
}

export function renderHome(template, data, render) {
  const root = '<div id="root"></div>';
  if (!template.includes(root)) throw Error("缺少首页模板");
  const seed = homeDataset(data);
  // JSON 位于 script 原始文本中，转义所有标签起点，避免社区内容结束脚本。
  const json = JSON.stringify(seed).replaceAll("<", "\\u003c");
  const tag = `<script type="application/json" id="openlist-home">${json}</script>`;
  return template.replace(root, () => `<div id="root">${render(seed)}</div>${tag}`);
}
