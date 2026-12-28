import { useState } from "react";
import { Check, ChevronDown, Info, Plus, X } from "lucide-react";
import type { ProjectItem } from "../types";
import { projectHref } from "../utils/catalog";
import { evidence } from "../utils/clues";
import { comparisonRows, compareHref, comparisonView, MAX_PICKS } from "../utils/comparison";
import { formatShortDate } from "../utils/format";
import { Back, Link, navigate, useCompact } from "../utils/navigation";
import { projectName } from "../utils/presentation";
import { Action, Art, External, Highlight, Modal } from "./Common";
import { useSelection } from "./Selection";

type Row = ReturnType<typeof comparisonRows>[number]["rows"][number];

function Mention({ item, feature }: { item: ProjectItem; feature: string }) {
  const ref = evidence(item, feature);
  if (!ref) return <span className="muted">未提及</span>;
  return (
    <details className="evidence-link">
      <summary aria-label={projectName(item) + " · " + feature + " · 查看提及依据"}>
        <Check size={15} />有提及<ChevronDown size={13} />
      </summary>
      <div className="excerpt">
        <p><Highlight text={ref.text} terms={[ref.keyword]} /></p>
        {ref.post ?
          <External href={ref.post.topicUrl}>{formatShortDate(ref.post.createdAt)} 原帖</External> :
          <small>来自归档摘要</small>}
      </div>
    </details>
  );
}

function Value({ item, row, index }: { item: ProjectItem; row: Row; index: number }) {
  const value = row.values[index];
  if (["未提及", "未收录"].includes(value)) return <span className="muted">{value}</span>;
  if (row.kind === "feature") return <Mention item={item} feature={row.label} />;
  if (row.kind === "repo") return <Action item={item} />;
  if (row.kind === "demo") return <External href={value}>查看链接</External>;
  if (row.kind === "topic") return <External href={item.topicUrl}><span>{value}</span></External>;
  return value;
}

function ColumnHead({ item }: { item: ProjectItem }) {
  const { toggle } = useSelection();
  return (
    <th scope="col">
      <div className="th-top">
        <Link className="compare-open" href={projectHref(item)}>
          <Art item={item} /><b>{projectName(item)}</b>
        </Link>
        <button className="icon-btn" aria-label={"移除 " + projectName(item)} onClick={() => toggle(item)}>
          <X size={15} />
        </button>
      </div>
    </th>
  );
}

function Table({ visible, only }: { visible: ProjectItem[]; only: boolean }) {
  const { picks, open } = useSelection();
  const groups = comparisonRows(visible, only);
  return (
    <table className="matrix-table" aria-label="项目能力和社区数据对比">
      <thead>
        <tr>
          <th scope="col">{picks.length < MAX_PICKS ?
            <button className="text-btn" onClick={open}><Plus size={15} />再选一个</button> : "对比项"}</th>
          {visible.map(p => <ColumnHead key={p.id} item={p} />)}
        </tr>
      </thead>
      {groups.map(group => <tbody key={group.title}>
        <tr className="field-group"><th scope="rowgroup" colSpan={visible.length + 1}>{group.title}</th></tr>
        {group.rows.map(row => (
          <tr key={row.label}>
            <th scope="row">{row.label}</th>
            {visible.map((item, i) => <td key={item.id}><Value item={item} row={row} index={i} /></td>)}
          </tr>
        ))}
      </tbody>)}
      {!groups.length && <tbody><tr>
        <td colSpan={visible.length + 1}>当前归档字段没有可见差异。</td>
      </tr></tbody>}
      <tfoot>
        <tr>
          <th scope="row">直达</th>
          {visible.map(item => <td key={item.id}><Action item={item} /></td>)}
        </tr>
      </tfoot>
    </table>
  );
}

function Explanation({ close }: { close: () => void }) {
  return (
    <Modal title="如何判断差异" close={close}>
      <div className="explanation">
        <p>项目用途来自社区标题或归档摘要。「有提及」表示标题或摘要中出现了相应词语，点开可以查看原句和出处。</p>
        <p>线索可能来自旧帖、计划或预发布说明。请到仓库和原帖核对版本、系统要求与实际能力。「未提及」表示归档资料不足。</p>
        <p>社区记录累加项目关联的帖子。开启「只看差异」会隐藏当前列内容相同的行。时间均按 UTC 展示。</p>
      </div>
    </Modal>
  );
}

export function Matrix({ compact = false }: { compact?: boolean }) {
  const { picks, summaryNotice } = useSelection();
  if (summaryNotice) return <p className="empty" role="status">{summaryNotice}</p>;
  return <ReadyMatrix compact={compact} picks={picks} />;
}

function ReadyMatrix({ compact, picks }: { compact: boolean; picks: ProjectItem[] }) {
  const narrow = useCompact();
  const switchPair = (narrow || compact) && picks.length === MAX_PICKS;
  const [panel, setPanel] = useState({ only: false, third: false });
  const view = compact ? panel : comparisonView(new URLSearchParams(location.search));
  const [help, setHelp] = useState(false);
  const other = view.third && switchPair ? picks[2] : picks[1];
  const visible = switchPair ? [picks[0], other] : picks;
  function change(next: typeof view) {
    if (compact) setPanel(next);
    else navigate(compareHref(picks, next), true);
  }
  return (
    <div className={"matrix" + (compact ? " compact" : "")}>
      <div className="matrix-toolbar">
        <button className="different-switch" aria-pressed={view.only}
          onClick={() => change({ ...view, only: !view.only })}><span />只看差异</button>
        <button className="text-btn" onClick={() => setHelp(true)}><Info size={15} />如何判断</button>
      </div>
      {switchPair && <div className="pairs" role="group" aria-label="选择对比组合">
        {picks.slice(1).map(p => (
          <button key={p.id} aria-pressed={p === other} onClick={() => change({ ...view, third: p === picks[2] })}>
            {projectName(picks[0])} / {projectName(p)}
          </button>
        ))}
      </div>}
      <Table visible={visible} only={view.only} />
      {help && <Explanation close={() => setHelp(false)} />}
    </div>
  );
}

function Shortlist() {
  const { picks, open, toggle } = useSelection();
  return (
    <div className="shortlist">
      {picks.map(p => <div key={p.id}>
        <Art item={p} /><Link href={projectHref(p)}>{projectName(p)}</Link>
        <button className="icon-btn" aria-label={"移除 " + projectName(p)} onClick={() => toggle(p)}>
          <X size={16} />
        </button>
      </div>)}
      <p>{picks.length ? "再选一个项目就能并排看差异。" : "选择 2 至 3 个项目，对照用途、功能线索与社区记录。"}</p>
      <button className="btn primary" onClick={open}><Plus size={16} />添加项目</button>
      <Link className="btn" href="/">继续检索</Link>
    </div>
  );
}

export function Comparison() {
  const { picks, pending, missing, dropMissing } = useSelection();
  return (
    <section className="page compare">
      <div className="topline"><Back /><span>已选 {picks.length} / {MAX_PICKS}</span></div>
      <h1 className="page-title">项目对比</h1>
      <p className="subtitle">点开「有提及」查看标题或摘要中的依据。未提及的功能仍需到原帖核实。</p>
      {missing && !pending && <div className="notice" role="status">
        当前归档未找到部分项目。<button onClick={dropMissing}>移除未找到的项目</button>
      </div>}
      {pending ? <p className="empty">正在归档中查找其余项目…</p> :
        picks.length > 1 ? <Matrix /> : <Shortlist />}
    </section>
  );
}
