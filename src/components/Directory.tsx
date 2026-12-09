import { useMemo } from "react";
import { LayoutGrid, List } from "lucide-react";
import type { ProjectsDataset } from "../types";
import { categories, directoryHref, filterProjects, PAGE_SIZE, sortOptions } from "../utils/catalog";
import { formatShortDate } from "../utils/format";
import { Link, navigate } from "../utils/navigation";
import { HeroSection } from "./HeroSection";
import { ProjectCard } from "./ProjectCard";

type Controls = { params: URLSearchParams; change: (changes: Record<string, string>) => void };
function CategoryMenu({ data, params, change }: Controls & { data: ProjectsDataset }) {
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of data.items) map.set(p.category, (map.get(p.category) ?? 0) + 1);
    return map;
  }, [data.items]);
  const options = ["", ...new Set([...categories, ...counts.keys()])];
  const selected = params.get("category") || "";
  return (
    <aside className="rail">
      <h2>项目领域</h2>
      <div className="rail-list">
        {options.map((c) => (
          <button key={c} aria-pressed={selected === c} onClick={() => change({ category: c })}>
            {c || "全部领域"}
            <small>{(c ? (counts.get(c) ?? 0) : data.items.length).toLocaleString()}</small>
          </button>
        ))}
      </div>
      <select
        className="mobile-category"
        aria-label="项目领域"
        value={selected}
        onChange={(e) => change({ category: e.target.value })}
      >
        {options.map((c) => (
          <option value={c} key={c}>
            {c || "全部领域"}
          </option>
        ))}
      </select>
      <div className="snapshot">
        <small>归档更新</small>
        <time>{formatShortDate(data.updatedAt)}</time>
      </div>
    </aside>
  );
}

function Filters({ params, change }: Controls) {
  return (
    <div className="filters">
      {Object.entries({ repo: "有开源仓库", multi: "多帖项目" }).map(([key, label]) => {
        const active = params.get(key) === "1";
        return (
          <button key={key} aria-pressed={active} onClick={() => change({ [key]: active ? "" : "1" })}>
            {label}
          </button>
        );
      })}
      <select
        aria-label="排序"
        value={params.get("sort") || "newest"}
        onChange={(e) => change({ sort: e.target.value })}
      >
        {Object.entries(sortOptions).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <select
        aria-label="发布时间"
        value={params.get("days") || ""}
        onChange={(e) => change({ days: e.target.value })}
      >
        <option value="">全部时间</option>
        {[7, 30, 90].map((n) => (
          <option key={n} value={n}>
            近 {n} 天
          </option>
        ))}
      </select>
      {["author", "tag", "month"]
        .filter((k) => params.has(k))
        .map((k) => (
          <button key={k} onClick={() => change({ [k]: "" })}>
            {params.get(k)} ×
          </button>
        ))}
      {["q", "category", "repo", "multi", "days", "author", "tag", "month", "sort"].some((k) =>
        params.has(k),
      ) && (
        <Link className="reset" href={params.get("view") === "grid" ? "/?view=grid" : "/"}>
          清除条件
        </Link>
      )}
    </div>
  );
}

function Pagination({ page, pages, params }: { page: number; pages: number; params: URLSearchParams }) {
  if (pages <= 1) return null;
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  const href = (n: number) => directoryHref(params, { page: String(n) });
  return (
    <nav className="pager" aria-label="结果分页">
      <small>
        第 {page} / {pages} 页
      </small>
      {page > 1 && <Link href={href(page - 1)}>上一页</Link>}
      {Array.from({ length: Math.min(5, pages) }, (_, i) => i + start).map((n) => (
        <Link key={n} className="pagenum" aria-current={n === page ? "page" : undefined} href={href(n)}>
          {n}
        </Link>
      ))}
      {page < pages && <Link href={href(page + 1)}>下一页</Link>}
    </nav>
  );
}

export function Directory({ data, params }: { data: ProjectsDataset; params: URLSearchParams }) {
  const change = (changes: Record<string, string>) => navigate(directoryHref(params, changes), true);
  const filtered = useMemo(() => filterProjects(data.items, params), [data.items, params]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.max(1, Math.min(pages, Math.floor(Number(params.get("page"))) || 1));
  const grid = params.get("view") === "grid";
  return (
    <div className="frame">
      <CategoryMenu {...{ data, params, change }} />
      <section className="directory">
        <HeroSection
          total={data.stats.totalTopics}
          query={params.get("q") || ""}
          onQuery={(q) => change({ q })}
        />
        <div className="titlebar">
          <h2>
            项目目录 <small>{filtered.length.toLocaleString()} 个项目</small>
          </h2>
          <button
            className="view"
            onClick={() => change({ view: grid ? "" : "grid" })}
            aria-label={grid ? "切换清单视图" : "切换卡片视图"}
          >
            {grid ? <List size={16} /> : <LayoutGrid size={16} />} {grid ? "清单" : "卡片"}
          </button>
        </div>
        <Filters {...{ params, change }} />
        <div className={grid ? "entries grid" : "entries"}>
          {filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((item) => (
            <ProjectCard key={item.id} item={item} />
          ))}
        </div>
        {!filtered.length && (
          <div className="empty">
            <h2>{data.isPartial ? "当前已载入的项目中没有匹配项" : "没有找到匹配的项目"}</h2>
            <p>试试缩短关键词，或清除条件重新浏览。</p>
            <Link href="/">查看全部项目 →</Link>
          </div>
        )}
        <Pagination {...{ page, pages, params }} />
      </section>
    </div>
  );
}
