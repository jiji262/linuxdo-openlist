import { useEffect, useMemo } from "react";
import { Comparison } from "./components/Comparison";
import { Directory } from "./components/Directory";
import { Discovery } from "./components/Discovery";
import { Footer } from "./components/Footer";
import { InsightsSection } from "./components/InsightsSection";
import { Navbar } from "./components/Navbar";
import { ProjectDetail } from "./components/ProjectDetail";
import { SelectionProvider, useSelection } from "./components/Selection";
import { Empty } from "./components/Common";
import { projectAt } from "./utils/catalog";
import { compareHref } from "./utils/comparison";
import { formatShortDate } from "./utils/format";
import { focusSearch, goBack, navigate, useLocation, usePagePosition } from "./utils/navigation";
import { useDataset } from "./utils/useDataset";
import type { ProjectsDataset } from "./types";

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
  if (path === "/") return <Directory data={data} params={params} />;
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

function Status({ data, failed, loading, retry }: ReturnType<typeof useDataset>) {
  if (failed) return (
    <div className="notice" role="alert">
      {data?.isPartial ? "完整归档加载失败，目前只能浏览首批项目。" : "暂时无法加载项目归档。"}
      <button onClick={retry}>重新加载</button>
    </div>
  );
  if (!data) return <p className="empty" role="status">正在载入项目归档…</p>;
  if (data.isPartial) return <p className="notice" role="status">已载入首批项目，正在补全归档…</p>;
  if (data.dataSource === "static-fallback") return (
    <div className="notice" role="status">
      正在浏览 {formatShortDate(data.updatedAt)} 的本地归档快照
      <button disabled={loading} onClick={retry}>{loading ? "正在重试…" : "重试在线归档"}</button>
    </div>
  );
  return null;
}

export function App() {
  const route = useLocation();
  const status = useDataset();
  const { data, failed } = status;
  const url = useMemo(() => new URL(route, location.origin), [route]);
  const path = url.pathname.replace(/\/$/, "") || "/";
  useLegacyLinks();
  usePagePosition(path, url.searchParams.get("page"), Boolean(data));
  useEffect(() => {
    const title = titles[path] || document.querySelector("main h1, main h2")?.textContent;
    document.title = (title || "社区开源归档") + " · LINUX DO OpenList";
  }, [path, data]);
  return (
    <SelectionProvider data={data} url={url} failed={failed}>
      <Shortcuts />
      <a className="skip-link" href="#main">跳到主要内容</a>
      <Navbar path={path} />
      <div className="wrap">
        <main id="main" tabIndex={-1}>
          <Status {...status} />
          {data && <Screen data={data} path={path} params={url.searchParams} failed={failed} />}
        </main>
        <Footer date={data?.updatedAt} />
      </div>
    </SelectionProvider>
  );
}
