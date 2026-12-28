import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, Expand } from "lucide-react";
import type { ProjectItem } from "../types";
import { directoryHref, projectHref, projectId } from "../utils/catalog";
import { clues } from "../utils/clues";
import { compareHref } from "../utils/comparison";
import { formatShortDate, getHostLabel } from "../utils/format";
import { Link, navigate, useCompact } from "../utils/navigation";
import { introduction, projectName } from "../utils/presentation";
import { Art, Badges, Highlight, Modal } from "./Common";
import { Matrix } from "./Comparison";
import { Resources, SourceInfo, Timeline } from "./ProjectDetail";
import { Join, useSelection } from "./Selection";

interface Props { items: ProjectItem[]; terms: string[]; params: URLSearchParams }
interface Cursor { index: number; select: (i: number) => void }

function Preview({ item, terms }: { item: ProjectItem; terms: string[] }) {
  const { summaryNotice } = useSelection();
  return (
    <article className="preview-pane">
      <div className="name-panel">
        <Art item={item} />
        <div><h2>{projectName(item)}</h2><span>@{item.author.username}　/　{item.repoSlug || item.category}</span></div>
        <Join item={item} />
      </div>
      <p className="intro"><Highlight text={introduction(item) || item.title} terms={terms} /></p>
      <Badges item={item} limit={6} />
      <Resources item={item} compact />
      {!item.repoUrl && <p className="muted">尚未收录仓库，原帖中可能有链接。</p>}
      <div className="signal-row">
        <div><small>社区点赞</small><strong>{item.likes.toLocaleString()}</strong></div>
        <div><small>回复</small><strong>{item.replies.toLocaleString()}</strong></div>
        <div><small>关联帖</small><strong>{item.postCount}</strong></div>
        <div><small>最新发帖</small><strong>{formatShortDate(item.createdAt)}</strong></div>
      </div>
      {summaryNotice ? <p role="status">{summaryNotice}</p> : <SourceInfo compact item={item} terms={terms} />}
      <Timeline compact item={item} terms={terms} />
    </article>
  );
}

function Steps({ index, select, length }: Cursor & { length: number }) {
  return (
    <div className="steps">
      <small>{index + 1} / {length}</small>
      <button className="icon-btn" aria-label="上一个项目" disabled={!index} onClick={() => select(index - 1)}>
        <ChevronLeft size={16} />
      </button>
      <button className="icon-btn" aria-label="下一个项目" disabled={index >= length - 1} onClick={() => select(index + 1)}>
        <ChevronRight size={16} />
      </button>
    </div>
  );
}

function SidePreview({ items, terms, index, select }: Props & Cursor) {
  const { picks, open } = useSelection();
  const [side, setSide] = useState(false);
  const comparing = side && picks.length >= 2;
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { ref.current?.scrollTo(0, 0); }, [items[index].id, comparing]);
  useEffect(() => { if (picks.length < 2) setSide(false); }, [picks]);
  return (
    <section className="side-preview" aria-label="项目预览">
      <div className="preview-tools">
        <div>
          <button aria-pressed={!comparing} onClick={() => setSide(false)}>速览</button>
          <button aria-pressed={comparing} onClick={() => picks.length >= 2 ? setSide(true) : open()}>
            并排对比 <b>{picks.length}</b>
          </button>
        </div>
        {comparing ?
          <Link className="text-btn" href={compareHref(picks)}>展开对比 <Expand size={14} /></Link> :
          <Steps index={index} select={select} length={items.length} />}
      </div>
      <div className="preview-scroll" ref={ref}>
        {comparing ? <Matrix compact /> : <Preview key={items[index].id} item={items[index]} terms={terms} />}
      </div>
    </section>
  );
}

function ResultList({ items, index, select, terms }: Props & Cursor) {
  const { toggle } = useSelection();
  const ref = useRef<HTMLDivElement>(null);
  function step(event: KeyboardEvent, at: number) {
    if (event.key === " ") {
      event.preventDefault();
      return toggle(items[at]);
    }
    if (event.key === "Enter") {
      event.preventDefault();
      return navigate(projectHref(items[at]));
    }
    if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const next = Math.min(items.length - 1, Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)));
    select(next);
    ref.current?.querySelectorAll<HTMLButtonElement>(".peek-item")[next]?.focus();
  }
  useLayoutEffect(() => {
    const list = ref.current;
    const active = list?.querySelector<HTMLElement>(".current");
    if (!list || !active) return;
    const bottom = active.offsetTop + active.offsetHeight - list.clientHeight;
    if (list.scrollTop < bottom) list.scrollTop = bottom;
    if (list.scrollTop > active.offsetTop) list.scrollTop = active.offsetTop;
  }, [items[index].id]);
  return (
    <div className="split-list" ref={ref}>
      {items.map((item, i) => (
        <article key={item.id} className={"split-item" + (index === i ? " current" : "")}>
          <button className="peek-item" onClick={() => select(i)} aria-pressed={index === i}
            onKeyDown={event => step(event, i)} aria-label={"速览 " + projectName(item)}>
            <Art item={item} />
            <span>
              <b><Highlight text={projectName(item)} terms={terms} /></b>
              <small>{clues(item).platforms[0] || item.category} · {getHostLabel(item.repoHost)} · {item.postCount} 帖</small>
            </span>
          </button>
          <Join item={item} compact />
        </article>
      ))}
    </div>
  );
}

export function SplitView({ items, terms, params }: Props) {
  const compact = useCompact();
  const active = Number(params.get("preview"));
  const index = Math.max(0, items.findIndex(p => projectId(p) === active));
  const item = items[index];
  function select(i?: number) {
    const preview = i === undefined ? "" : String(projectId(items[i]));
    navigate(directoryHref(params, { page: params.get("page") || "", preview }), true);
  }
  const props = { items, terms, params, index, select };
  return (
    <section className="split">
      <div className="list-panel">
        <ResultList {...props} />
        <div className="key-hints"><kbd>↑</kbd><kbd>↓</kbd>速览 <kbd>空格</kbd>选入对比 <kbd>D</kbd>对比</div>
      </div>
      {!compact && <SidePreview {...props} />}
      {compact && active === projectId(item) &&
        <Modal title="项目速览" className="quick-look" close={() => select()}>
          <Preview key={item.id} item={item} terms={terms} />
        </Modal>}
    </section>
  );
}
