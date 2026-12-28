import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowRight, Check, Columns2, Plus, Search, X } from "lucide-react";
import type { ProjectItem, ProjectsDataset } from "../types";
import { filterProjects, projectAt, projectId } from "../utils/catalog";
import { compareHref, comparisonView, MAX_PICKS, readComparison, selectionHref, shortlist } from "../utils/comparison";
import { Link, navigate } from "../utils/navigation";
import { introduction, projectName } from "../utils/presentation";
import type { Catalog } from "../utils/searchIndex";
import { Art, Modal } from "./Common";

type Selection = {
  picks: ProjectItem[];
  toggle: (item: ProjectItem) => void;
  clear: () => void;
  open: () => void;
  pending: boolean;
  summaryNotice?: string;
  missing: boolean;
  dropMissing: () => void;
};
const SelectionContext = createContext<Selection | null>(null);
const emptyItems: ProjectItem[] = [];
const maxCandidates = 10;

export function useSelection() {
  const selection = useContext(SelectionContext);
  if (!selection) throw Error("缺少项目对比上下文");
  return selection;
}

function useChoices(data: ProjectsDataset | undefined, url: URL, failed: boolean) {
  const onCompare = url.pathname.replace(/\/$/, "") === "/compare";
  // undefined 表示本次访问还没有选择，可以从历史链接恢复。空数组表示主动清空。
  const [saved, save] = useState<number[]>();
  const ids = useMemo(() => saved ?? (onCompare ? readComparison(url.searchParams) : []), [saved, onCompare, url]);
  const items = data?.items ?? emptyItems;
  const picks = useMemo(() => shortlist(items, ids), [items, ids]);
  const missing = picks.length < MAX_PICKS && ids.some(id => !projectAt(picks, String(id)));
  const pending = Boolean(missing && !failed && (!data || data.isPartial));
  useLayoutEffect(() => {
    if (!onCompare) return;
    if (!saved) save(ids);
    navigate(selectionHref(ids, comparisonView(url.searchParams)), true);
  }, [onCompare, ids, saved, url]);
  const update = (next: ProjectItem[]) => save(next.map(projectId));
  return { picks, update, pending, missing, onCompare };
}

export function SelectionProvider({ data, url, children, failed }: {
  data?: Catalog; url: URL; children: ReactNode; failed: boolean;
}) {
  const { picks, update, pending, missing, onCompare } = useChoices(data, url, failed);
  const [show, setShow] = useState(false);
  const [notice, setNotice] = useState("");
  const open = () => setShow(true);
  useEffect(() => setShow(false), [url.pathname]);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 2800);
    return () => clearTimeout(timeout);
  }, [notice]);
  function toggle(item: ProjectItem) {
    if (pending) return;
    if (picks.includes(item)) update(picks.filter(p => p !== item));
    else if (picks.length < MAX_PICKS) update([...picks, item]);
    else setNotice("最多对比 " + MAX_PICKS + " 个项目，请先移除一个");
  }
  const summaryNotice = data?.stage === "directory"
    ? failed ? "部分摘要暂不可用，请重试加载归档。" : "正在补全项目摘要…"
    : undefined;
  return (
    <SelectionContext.Provider value={{
      picks, toggle, open, clear: () => update([]), pending, summaryNotice, missing, dropMissing: () => update(picks),
    }}>
      {children}
      {!onCompare && picks.length > 0 && <Dock />}
      {show && <Picker data={data} onCompare={onCompare} close={() => setShow(false)} />}
      {notice && <p className="toast" role="status">{notice}</p>}
    </SelectionContext.Provider>
  );
}

export function Join({ item, label = "对比", compact = false }: {
  item: ProjectItem; label?: string; compact?: boolean;
}) {
  const { picks, toggle, pending } = useSelection();
  const checked = picks.includes(item);
  const action = (checked ? "移出对比" : "加入对比") + " · " + projectName(item);
  return (
    <button className={"join" + (checked ? " checked" : "")} type="button"
      title={action} aria-label={action} aria-pressed={checked} disabled={pending} onClick={() => toggle(item)}>
      {checked ? <Check size={16} /> : <Plus size={16} />}
      {!compact && (checked ? "已选" : label)}
    </button>
  );
}

export function CompareEntry({ current }: { current: boolean }) {
  const { picks, open, pending } = useSelection();
  const label = "项目对比，已选 " + picks.length + " 个";
  const content = <><Columns2 size={17} /><span>对比</span><b>{picks.length}</b></>;
  if (picks.length >= 2 && !current)
    return <Link className="compare-entry" href={compareHref(picks)} aria-label={label}>{content}</Link>;
  return <button className="compare-entry" aria-label={label} disabled={pending} onClick={open}
    aria-current={current ? "page" : undefined}>{content}</button>;
}

function PickStrip() {
  const { picks, toggle } = useSelection();
  return (
    <div className="pick-strip">
      {picks.map(p => (
        <div className="pill" key={p.id}>
          <Art item={p} /><b title={projectName(p)}>{projectName(p)}</b>
          <button className="icon-btn" aria-label={"移除 " + projectName(p)} onClick={() => toggle(p)}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

function Dock() {
  const { picks, open, clear } = useSelection();
  return (
    <aside className="dock-wrap" aria-label="对比栏">
      <div className="dock">
        <button className="pick-number" onClick={open} aria-label="管理对比项目">
          <Columns2 size={16} />已选 <strong>{picks.length}</strong><small>/ {MAX_PICKS}</small>
          <span className="mobile-picks">{picks.map(p => <Art key={p.id} item={p} />)}</span>
        </button>
        <PickStrip />
        {picks.length > 1 && picks.length < MAX_PICKS &&
          <button className="add-more" onClick={open}><Plus size={15} />再选一个</button>}
        <button className="clear-dock" onClick={clear}>清空</button>
        {picks.length > 1 ?
          <Link className="btn ink" href={compareHref(picks)}>对比差异 <ArrowRight size={16} /></Link> :
          <button className="btn ink" onClick={open}>再选一个 <Plus size={16} /></button>}
      </div>
    </aside>
  );
}

function EmptyChoices({ data }: { data?: Catalog }) {
  const incomplete = !data || data.isPartial || data.stage === "directory";
  return <p>{incomplete ? "已加载的字段中暂无其他匹配项。" : "没有其他匹配项目，请更换关键词。"}</p>;
}

function Picker({ data, close, onCompare }: { data?: Catalog; close: () => void; onCompare: boolean }) {
  const items = data?.items ?? emptyItems;
  const { picks, clear } = useSelection();
  const [q, setQuery] = useState("");
  const list = useMemo(() => {
    const query = q.trim() || (location.pathname === "/" ? new URLSearchParams(location.search).get("q") : "");
    const matches = filterProjects(items, new URLSearchParams({ q: query || "" }));
    return matches.filter(p => !picks.includes(p)).slice(0, maxCandidates);
  }, [items, q, picks]);
  return (
    <Modal className="picker" title={"对比项目 · " + picks.length + " / " + MAX_PICKS} close={close}>
      <div className="picker-content">
        {picks.length > 0 && <PickStrip />}
        {picks.length < MAX_PICKS ? <>
          <label className="picker-search"><Search size={18} />
            <input type="search" value={q} onChange={e => setQuery(e.target.value)}
              aria-label="搜索其他项目" placeholder="输入用途或项目名，添加到对比" />
          </label>
          {!list.length && <EmptyChoices data={data} />}
          {list.map(item => <div className="candidate" key={item.id}>
            <Art item={item} /><div><b>{projectName(item)}</b><p>{introduction(item) || item.category}</p></div>
            <Join item={item} />
          </div>)}
        </> : <p>已选满，移除一个项目后可以继续添加。</p>}
      </div>
      <div className="modal-actions">
        <button className="text-btn" disabled={!picks.length} onClick={clear}>清空已选</button>
        {!onCompare && picks.length > 1 ?
          <Link className="btn primary" href={compareHref(picks)} onClick={close}>对比差异 <ArrowRight size={16} /></Link> :
          <button className="btn ink" onClick={close}>{onCompare ? "完成" : "继续浏览"}</button>}
      </div>
    </Modal>
  );
}
