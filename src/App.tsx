import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Directory } from "./components/Directory";
import { Discovery } from "./components/Discovery";
import { Footer } from "./components/Footer";
import { InsightsSection } from "./components/InsightsSection";
import { Navbar } from "./components/Navbar";
import { ProjectDetail } from "./components/ProjectDetail";
import { projectAt } from "./utils/catalog";
import { Link, navigate, useLocation } from "./utils/navigation";
import { useDataset } from "./utils/useDataset";
import type { ProjectsDataset } from "./types";

const legacy: Record<string, string> = { "#featured": "/discover", "#insights": "/stats", "#directory": "/" };
function useShortcuts() {
  useEffect(() => {
    function redirect() {
      const next = legacy[location.hash];
      if (location.pathname === "/" && next) {
        history.replaceState(null, "", next);
        window.dispatchEvent(new PopStateEvent("popstate"));
      }
    }
    function keydown(e: KeyboardEvent) {
      const typing =
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName));
      if (!(e.key === "/" && !typing) && !((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) return;
      e.preventDefault();
      if (location.pathname !== "/") navigate("/");
      requestAnimationFrame(() => document.getElementById("project-search")?.focus());
    }
    redirect();
    window.addEventListener("hashchange", redirect);
    window.addEventListener("keydown", keydown);
    return () => {
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("hashchange", redirect);
    };
  }, []);
}

function Screen({
  data,
  path,
  params,
  failed,
}: {
  data: ProjectsDataset;
  path: string;
  params: URLSearchParams;
  failed: boolean;
}) {
  if (path === "/") return <Directory data={data} params={params} />;
  if (path === "/discover") return <Discovery data={data} />;
  if (path === "/stats") return <InsightsSection data={data} />;
  const match = /^\/projects\/(\d+)$/.exec(path);
  const item = match && projectAt(data.items, match[1]);
  if (item) return <ProjectDetail key={item.id} item={item} />;
  if (match && data.isPartial)
    return <div className="empty">{failed ? "首批项目中未找到该档案" : "正在完整归档中查找项目…"}</div>;
  return (
    <div className="empty">
      <h1>{match ? "没有找到这个项目" : "页面不存在"}</h1>
      <Link href="/">返回项目索引 →</Link>
    </div>
  );
}

export function App() {
  const route = useLocation();
  const { data, failed, retry } = useDataset();
  const url = useMemo(() => new URL(route, location.origin), [route]);
  const path = url.pathname.replace(/\/$/, "") || "/";
  const page = url.searchParams.get("page");
  const last = useRef({ path, page });
  const main = useRef<HTMLElement>(null);
  useShortcuts();
  useLayoutEffect(() => {
    if (last.current.path !== path) {
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    } else if (last.current.page !== page && page) document.querySelector(".titlebar")?.scrollIntoView();
    last.current = { path, page };
  }, [path, page]);
  useEffect(() => {
    const name = document.querySelector("main h1")?.textContent;
    document.title = (path === "/discover" ? "发现" : name || "社区开源归档") + " · LINUX DO OpenList";
  }, [path, data]);
  return (
    <div className={path === "/discover" ? "site edition" : "site"}>
      <div className="wrap">
        <Navbar path={path} />
        <main ref={main} tabIndex={-1}>
          {failed && (
            <div className="notice" role="alert">
              完整归档加载失败。 <button onClick={retry}>重新加载</button>
            </div>
          )}
          {data?.isPartial && !failed && (
            <p className="notice" role="status">
              已载入首批项目，正在补全归档…
            </p>
          )}
          {data ? (
            <Screen data={data} path={path} params={url.searchParams} failed={failed} />
          ) : (
            !failed && (
              <p className="empty" role="status">
                正在载入项目索引…
              </p>
            )
          )}
        </main>
        <Footer date={data?.updatedAt} />
      </div>
    </div>
  );
}
