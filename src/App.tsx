import { Component, lazy, Suspense, useEffect, useMemo, type ReactNode } from "react";
import { Directory } from "./components/Directory";
import { Footer } from "./components/Footer";
import { Navbar } from "./components/Navbar";
import { SelectionProvider, useSelection } from "./components/Selection";
import { Empty } from "./components/Common";
import { projectAt } from "./utils/catalog";
import { compareHref } from "./utils/comparison";
import { formatShortDate } from "./utils/format";
import { focusSearch, goBack, navigate, useLocation, usePagePosition } from "./utils/navigation";
import { useDataset } from "./utils/useDataset";
import type { ProjectsDataset } from "./types";

const Comparison = lazy(() => import("./components/Comparison").then(m => ({ default: m.Comparison })));
const Discovery = lazy(() => import("./components/Discovery").then(m => ({ default: m.Discovery })));
const InsightsSection = lazy(() => import("./components/InsightsSection").then(m => ({ default: m.InsightsSection })));
const ProjectDetail = lazy(() => import("./components/ProjectDetail").then(m => ({ default: m.ProjectDetail })));

// 发布切换或断网时，旧页面引用的异步模块可能暂时不可用。保留导航和重试入口。
class PageBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return (
      <div className="notice" role="alert">
        页面加载失败，请检查网络后重试。
        <button onClick={() => location.reload()}>重新加载页面</button>
      </div>
    );
    return <Suspense fallback={<p className="empty" role="status">正在载入页面…</p>}>{this.props.children}</Suspense>;
  }
}

const legacy: Record<string, string> = { "#featured": "/discover", "#insights": "/stats", "#directory": "/" };
const titles: Record<string, string> = {
  "/": "开源项目检索", "/discover": "发现", "/stats": "归档统计", "/compare": "项目对比",
};

function useLegacyLinks() {
  useEffect(() => {
    function redirect() {
      const next = legacy[location.hash];
      if (location.pathname !== "/" || !next) return;
      history.replaceState(null, "", next);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
    redirect();
    window.addEventListener("hashchange", redirect);
    return () => window.removeEventListener("hashchange", redirect);
  }, []);
}

function typing(event: KeyboardEvent) {
  const target = event.target;
  return target instanceof HTMLElement && (target.isContentEditable ||
    ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName));
}

function modified(event: KeyboardEvent) {
  return event.metaKey || event.ctrlKey || event.altKey;
}

function triggerSearch(event: KeyboardEvent) {
  const shortcut = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
  const slash = event.key === "/" && !typing(event) && !modified(event);
  if (!shortcut && !slash) return false;
  event.preventDefault();
  focusSearch();
  return true;
}

function Shortcuts() {
  const { picks } = useSelection();
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.isComposing || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      if (triggerSearch(event) || typing(event)) return;
      if (modified(event)) return;
      if (event.key.toLowerCase() === "d") openComparison();
      if (event.key === "Escape") returnFromArchive();
    }
    function openComparison() {
      if (picks.length > 1 && location.pathname !== "/compare") navigate(compareHref(picks));
    }
    function returnFromArchive() {
      if (/^\/(compare|projects\/)/.test(location.pathname)) goBack();
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [picks]);
  return null;
}

function Screen({ data, path, params, failed }: {
  data: ProjectsDataset; path: string; params: URLSearchParams; failed: boolean;
}) {
  useEffect(() => {
    const title = titles[path] || document.querySelector("main h1, main h2")?.textContent;
    document.title = (title || "社区开源归档") + " · LINUX DO OpenList";
  }, [path, data]);
  if (path === "/") return <Directory data={data} params={params} failed={failed} />;
  if (path === "/discover") return <Discovery data={data} />;
  if (path === "/stats") return <InsightsSection data={data} />;
  if (path === "/compare") return <Comparison />;
  const match = /^\/projects\/(\d+)$/.exec(path);
  if (!match) return <Empty title="页面不存在" />;
  const item = projectAt(data.items, match[1]);
  if (item) return <ProjectDetail key={item.id} item={item} />;
  if (data.isPartial)
    return <p className="empty">{failed ? "首批项目中未找到该档案" : "正在完整归档中查找项目…"}</p>;
  return <Empty title="没有找到这个项目" />;
}

type State = ReturnType<typeof useDataset>;

function LoadFailure({ data, retry, older, showOlder }: State) {
  const fallback = data?.isPartial ? "在线归档加载失败，已保留首批项目。" : "暂时无法加载项目归档。";
  return (
    <div className="notice" role="alert">
      {data?.stage === "directory" ? "已保留项目目录，部分摘要暂时无法检索。" : fallback}
      <button onClick={retry}>重新加载</button>
      {older && <button onClick={showOlder}>查看 {formatShortDate(older.updatedAt)} 的完整归档（{older.items.length.toLocaleString()} 个项目）</button>}
    </div>
  );
}

function PartialStatus({ directory }: { directory: boolean }) {
  if (directory) return <p className="sr-only" role="status">正在匹配项目摘要…</p>;
  const home = (globalThis.location?.pathname ?? "/") === "/";
  return <p className={home ? "sr-only" : "notice"} role="status">已载入首批项目，正在补全归档…</p>;
}

function Status(state: State) {
  const { data, failed, loading, retry, details } = state;
  if (failed) return <LoadFailure {...state} />;
  if (details?.failed) return (
    <div className="notice" role="alert">
      暂时无法加载配图和补充链接，原帖和时间线仍可查看。
      <button onClick={details.retry}>重试加载详情</button>
    </div>
  );
  if (details) return <span className="sr-only" role="status">正在加载配图和补充链接…</span>;
  if (!data) return <p className="empty" role="status">正在载入项目归档…</p>;
  if (data.isPartial) return <PartialStatus directory={data.stage === "directory"} />;
  if (data.dataSource === "static-fallback") return (
    <div className="notice" role="status">
      正在浏览 {formatShortDate(data.updatedAt)} 的本地归档快照
      <button disabled={loading} onClick={retry}>{loading ? "正在重试…" : "重试在线归档"}</button>
    </div>
  );
  return null;
}

export function App({ initial }: { initial?: ProjectsDataset }) {
  const route = useLocation();
  const url = useMemo(() => new URL(route, globalThis.location?.origin ?? "https://openlist.invalid"), [route]);
  const status = useDataset(initial, url);
  const { data, failed } = status;
  const path = url.pathname.replace(/\/$/, "") || "/";
  useLegacyLinks();
  usePagePosition(path, url.searchParams.get("page"), Boolean(data));
  return (
    <SelectionProvider data={status.choices} url={url} failed={failed}>
      <Shortcuts />
      <a className="skip-link" href="#main">跳到主要内容</a>
      <Navbar path={path} />
      <div className="wrap">
        <main id="main" tabIndex={-1}>
          <Status {...status} />
          <PageBoundary key={path}>
            {data && <Screen data={data} path={path} params={url.searchParams} failed={failed} />}
          </PageBoundary>
        </main>
        <Footer date={data?.updatedAt} />
      </div>
    </SelectionProvider>
  );
}
