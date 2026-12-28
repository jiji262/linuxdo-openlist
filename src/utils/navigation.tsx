import { useLayoutEffect, useRef, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { ArrowLeft } from "lucide-react";

const current = () => location.pathname + location.search;

function listen(update: () => void) {
  window.addEventListener("popstate", update);
  return () => window.removeEventListener("popstate", update);
}

export function useLocation() {
  return useSyncExternalStore(listen, current, () => "/");
}

export function navigate(href: string, replace = false) {
  if (href === current()) return;
  if (replace) history.replaceState(history.state, "", href);
  else {
    const y = window.scrollY;
    const listTop = document.querySelector(".split-list")?.scrollTop;
    history.replaceState({ ...history.state, y, listTop }, "");
    history.pushState({ from: current(), entry: (history.state?.entry ?? 0) + 1 }, "", href);
  }
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function usePagePosition(path: string, page: string | null, ready: boolean) {
  const entry = globalThis.history?.state?.entry;
  const first = useRef(true);
  useLayoutEffect(() => {
    history.scrollRestoration = "manual";
    const { y, listTop } = history.state || {};
    // 首次接管时，用户可能已经在浏览服务端送达的卡片。
    if (!first.current || window.scrollY === 0) window.scrollTo(0, y ?? 0);
    first.current = false;
    if (listTop) document.querySelector(".split-list")?.scrollTo(0, listTop);
    if (!document.querySelector("main :focus, dialog[open]")) {
      document.querySelector("main")?.focus({ preventScroll: true });
    }
  }, [path, page, ready, entry]);
}

function localClick(event: MouseEvent<HTMLAnchorElement>) {
  return !event.defaultPrevented && event.button === 0 &&
    !(event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.currentTarget.target);
}

export function Link({ href = "/", onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a href={href} {...props} onClick={event => {
      onClick?.(event);
      if (!localClick(event)) return;
      event.preventDefault();
      if (href === current()) window.scrollTo(0, 0);
      else navigate(href);
    }} />
  );
}

const backLabels: Record<string, string> = {
  "/": "检索", "/discover": "发现", "/stats": "统计", "/compare": "对比",
};

function returnTo() {
  const from = history.state?.from;
  if (typeof from !== "string") return "/";
  const path = from.split("?")[0];
  return Object.hasOwn(backLabels, path) || /^\/projects\/\d+$/.test(path) ? from : "/";
}

export function goBack() {
  if (history.state?.from === returnTo()) history.back();
  else navigate("/");
}

export function Back() {
  const href = returnTo();
  return (
    <Link className="back" href={href} onClick={event => {
      if (!localClick(event)) return;
      event.preventDefault();
      goBack();
    }}>
      <ArrowLeft size={16} />返回{backLabels[href.split("?")[0]] ?? "档案"}
    </Link>
  );
}

export function focusSearch() {
  if (location.pathname !== "/") flushSync(() => navigate("/"));
  window.scrollTo(0, 0);
  const input = document.querySelector<HTMLInputElement>("#project-search");
  input?.focus({ preventScroll: true });
  input?.select();
}

export function useCompact() {
  const query = "(max-width: 700px)";
  return useSyncExternalStore(
    update => {
      const media = matchMedia(query);
      media.addEventListener("change", update);
      return () => media.removeEventListener("change", update);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}
