import { useSyncExternalStore, type AnchorHTMLAttributes } from "react";

function listen(update: () => void) {
  window.addEventListener("popstate", update);
  return () => window.removeEventListener("popstate", update);
}
const current = () => location.pathname + location.search;
export function useLocation() {
  return useSyncExternalStore(listen, current);
}
export function navigate(href: string, replace = false) {
  if (href === current()) return;
  const state = { from: current() };
  if (replace) history.replaceState(history.state, "", href);
  else history.pushState(state, "", href);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function Link({ href = "/", onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a
      href={href}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.shiftKey ||
          props.target
        )
          return;
        event.preventDefault();
        navigate(href);
      }}
    />
  );
}
