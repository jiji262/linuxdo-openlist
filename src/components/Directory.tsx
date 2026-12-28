import { lazy, useEffect, useLayoutEffect, useMemo } from "react";
import { flushSync } from "react-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { Catalog } from "../utils/searchIndex";
import { directoryHref, filterProjects, PAGE_SIZE, searchTerms } from "../utils/catalog";
import { Link, navigate } from "../utils/navigation";
import { Empty } from "./Common";
import { HeroSection } from "./HeroSection";
import { appliedFilters, Filters } from "./Filters";
import { ProjectCard, ProjectList } from "./ProjectCard";

const SplitView = lazy(() => import("./SplitView").then(m => ({ default: m.SplitView })));
const pageWindow = 5;

function markOnce(name: string) {
  if (!performance.getEntriesByName(name, "mark").length) performance.mark(name);
}

function resumeControls() {
  // 等当前渲染结束，逐次提交，避免第二次点击覆盖第一次的选择。
  const search = (q: string) => navigate(directoryHref(new URLSearchParams(location.search), { q }), true);
  const resume = (actions: (string | (() => void))[]) => queueMicrotask(() => {
    for (const action of actions) {
      flushSync(typeof action === "string" ? () => search(action) : action);
    }
  });
  window.dispatchEvent(new CustomEvent("openlist:interactive", { detail: resume }));
}

function Pagination({ page, pages, params }: { page: number; pages: number; params: URLSearchParams }) {
  if (pages <= 1) return null;
  const start = Math.max(1, Math.min(page - Math.floor(pageWindow / 2), pages - pageWindow + 1));
  const href = (n: number) => directoryHref(params, { page: String(n), preview: "" });
  return (
    <nav className="pager" aria-label="结果分页">
      <small>第 {page} / {pages} 页</small>
      {page > 1 && <Link href={href(page - 1)}><ArrowLeft size={15} />上一页</Link>}
      {Array.from({ length: Math.min(pageWindow, pages) }, (_, i) => i + start).map(n => (
        <Link key={n} className="pagenum" aria-current={n === page ? "page" : undefined} href={href(n)}>
          {n}
        </Link>
      ))}
      {page < pages && <Link href={href(page + 1)}>下一页<ArrowRight size={15} /></Link>}
    </nav>
  );
}

type DirectoryProps = { data: Catalog; params: URLSearchParams; failed: boolean };

function NoResults({ data, params, failed }: DirectoryProps) {
  const partial = data.isPartial;
  if (data.stage === "directory" && partial) {
    return <p className="empty" role="status">{failed ? "已加载的字段中暂无匹配项。" : "正在匹配项目摘要…"}</p>;
  }
  const query = params.get("q") || "";
  const canRelax = Boolean(query && appliedFilters(params).length);
  const view = params.get("view") || "";
  const href = (q: string) => directoryHref(new URLSearchParams(), { q, view });
  return (
    <Empty title={partial ? "首批项目中还没有匹配项" : "没有找到匹配的项目"}>
      <p>{partial ? "完整归档载入后可查看全部结果。" : "可以缩短关键词，或减少筛选条件。"}</p>
      {canRelax && <Link href={href(query)}>只按关键词搜索</Link>}
      <Link href={href("")}>查看全部项目 →</Link>
    </Empty>
  );
}

export function Directory({ data, params, failed }: DirectoryProps) {
  useLayoutEffect(resumeControls, []);
  useEffect(() => {
    markOnce("openlist:directory-ready");
    if (data.isPartial && !data.stage) return;
    markOnce("openlist:index-ready");
    if (data.stage === "directory") return;
    markOnce("openlist:search-ready");
  }, [data.isPartial, data.stage]);
  const change = (changes: Record<string, string>) => {
    navigate(directoryHref(params, { ...changes, preview: "" }), true);
  };
  const filtered = useMemo(() => filterProjects(data.items, params, Date.parse(data.updatedAt)), [data, params]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.max(1, Math.min(pages, Math.floor(Number(params.get("page"))) || 1));
  const start = (page - 1) * PAGE_SIZE;
  const items = filtered.slice(start, start + PAGE_SIZE);
  const view = params.get("view");
  const query = params.get("q") || "";
  const terms = searchTerms(query);
  const canPage = !data.isPartial || (failed && data.stage === "directory");
  return (
    <div className="find-page">
      <div className="find-head">
        <HeroSection query={query} onQuery={q => change({ q })} count={filtered.length} partial={data.isPartial} />
        <Filters {...{ data, params, change }} />
      </div>
      <section id="results" aria-label="项目检索结果" tabIndex={-1}>
        {!items.length ? <NoResults {...{ data, params, failed }} /> :
          view === "split" ? <SplitView {...{ items, terms, params }} /> :
          view === "list" ? <ProjectList {...{ items, terms }} /> :
          <div className="card-grid">
            {items.map((item, i) => (
              <ProjectCard key={item.id} item={item} terms={terms} position={start + i + 1} />
            ))}
          </div>}
      </section>
      {canPage && <Pagination {...{ page, pages, params }} />}
    </div>
  );
}
