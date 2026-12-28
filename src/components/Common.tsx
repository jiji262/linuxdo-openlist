import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { ArrowUpRight, Eye, Github, Heart, MessageSquare, X } from "lucide-react";
import type { ProjectItem } from "../types";
import { getHostLabel } from "../utils/format";
import { illustration } from "../utils/presentation";
import { directoryHref } from "../utils/catalog";
import { clues } from "../utils/clues";
import { Link } from "../utils/navigation";

export function Modal({ title, close, children, className }: {
  title: string; close: () => void; children: ReactNode; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={heading} className={className}
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="modal-content">
        <header className="modal-head">
          <h2 id={heading}>{title}</h2>
          <button className="icon-btn" type="button" aria-label="关闭" onClick={close}><X size={18} /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function External({ href, children, className, label }: {
  href: string; children: ReactNode; className?: string; label?: string;
}) {
  if (!/^https?:\/\//i.test(href)) return <span>{children}</span>;
  return (
    <a className={className} href={href} aria-label={label} target="_blank" rel="noreferrer noopener">
      {children}<ArrowUpRight size={14} aria-hidden />
    </a>
  );
}

export function Action({ item }: { item: ProjectItem }) {
  const label = item.repoHost ? getHostLabel(item.repoHost) : "仓库";
  return (
    <External className="out-link" href={item.repoUrl || item.topicUrl}
      label={(item.repoUrl ? label : "原帖") + " · " + item.name}>
      {item.repoUrl && item.repoHost === "github" && <Github size={15} />}
      {!item.repoUrl && <MessageSquare size={14} />}
      {item.repoUrl ? label : "原帖"}
    </External>
  );
}

export function Art(props: { item: ProjectItem } | { tile: number }) {
  const tile = "item" in props ? illustration(props.item) : props.tile;
  const column = tile % 3, row = Math.floor(tile / 3);
  return <span className="art" aria-hidden style={{ backgroundPosition: column * 50 + "% " + row * 50 + "%" }} />;
}

export function Highlight({ terms, text }: { terms: string[]; text: string }) {
  const keywords = terms.filter(Boolean).map(word => word.replace(/[.*+?^\x24{}()|[\]\\]/g, "\\$&"));
  if (!keywords.length) return text;
  const parts = text.split(new RegExp("(" + keywords.join("|") + ")", "gi"));
  return <>{parts.map((s, i) => i % 2 ? <mark key={i}>{s}</mark> : s)}</>;
}

export function Metrics({ item, more = false }: { item: ProjectItem; more?: boolean }) {
  return (
    <span className="metrics">
      <span title="累计点赞"><Heart size={14} />{item.likes.toLocaleString("zh-CN")}{more && " 赞"}</span>
      <span title="累计回复"><MessageSquare size={14} />{item.replies.toLocaleString("zh-CN")}{more && " 回复"}</span>
      {more && <span><Eye size={15} />{item.views.toLocaleString("zh-CN")} 浏览</span>}
    </span>
  );
}

const labels = { tag: "社区标签", platform: "平台线索", skill: "功能线索" };
export function Badge({ kind, value }: { kind: keyof typeof labels; value: string }) {
  const params = new URLSearchParams(globalThis.location?.pathname === "/" ? location.search : "");
  const active = params.get(kind) === value;
  const href = directoryHref(params, { [kind]: active ? "" : value, preview: "" });
  const title = (active ? "移除" : "筛选") + labels[kind] + " · " + value;
  return <Link className="badge" href={href} title={title} aria-current={active || undefined}>{value}</Link>;
}

export function Badges({ item, limit = 4 }: { item: ProjectItem; limit?: number }) {
  const { platforms, features } = clues(item);
  const list = platforms.length || features.length ? [...platforms, ...features] : item.tags;
  return (
    <div className="badges">
      {list.slice(0, limit).map(value => (
        <Badge key={value} value={value} kind={platforms.includes(value) ? "platform" :
          features.includes(value) ? "skill" : "tag"} />
      ))}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><h2>{title}</h2>{children ?? <Link href="/">返回项目检索 →</Link>}</div>;
}
