import { useMemo, useState } from "react";
import {
  ArrowDownWideNarrow, ArrowRight, CalendarDays, ChevronDown, Columns2, Files, Github,
  LayoutGrid, List, SlidersHorizontal, X, type LucideIcon,
} from "lucide-react";
import type { ProjectsDataset } from "../types";
import { categories, filterProjects, scopes, sortOptions } from "../utils/catalog";
import { archiveFor } from "../utils/archive";
import { features, platforms } from "../utils/clues";
import { searchesSummaries } from "../utils/home";
import type { Catalog } from "../utils/searchIndex";
import { Modal } from "./Common";

type Options = Record<string, string>;
type Controls = { params: URLSearchParams; change: (changes: Options) => void };
interface Props extends Controls { data: Catalog }
const toggles: Options = { repo: "有仓库", multi: "多帖项目", demo: "有演示或文档" };
const filters = [...Object.keys(toggles), "category", "scope", "platform", "skill", "days", "month", "tag", "author"];
const reset = Object.fromEntries([...filters, "sort"].map(key => [key, ""]));
export const appliedFilters = (params: URLSearchParams) => filters.filter(key => params.get(key));
const ranges: Options = { "": "全部时间", "7": "近 7 天", "30": "近 30 天", "90": "近 90 天" };
const views: [string, string, LucideIcon][] = [
  ["list", "清单", List], ["grid", "卡片", LayoutGrid], ["split", "双栏速览", Columns2],
];

function options(label: string, values: string[]) {
  return { "": label, ...Object.fromEntries(values.map(t => [t, t])) };
}

function order(params: URLSearchParams) {
  const hasQuery = Boolean(params.get("q")?.trim());
  const { match, newest, ...others } = sortOptions;
  return hasQuery ? { "": match, newest, ...others } : { "": "默认 · 最新发帖", ...others };
}

function Choice({ name, label, choices, controls, Icon, className }: {
  name: string; label: string; choices: Options; controls: Controls; Icon?: LucideIcon; className?: string;
}) {
  const { params, change } = controls;
  const raw = params.get(name) || "";
  const value = Object.hasOwn(choices, raw) ? raw : "";
  const keys = ["", ...Object.keys(choices).filter(Boolean)];
  return (
    <label className={"select " + (className || "")} data-active={Boolean(value)}>
      {Icon && <Icon size={15} />}<span>{choices[value]}</span><ChevronDown size={13} />
      <select aria-label={label} value={value} onChange={e => change({ [name]: e.target.value })}>
        {keys.map(key => <option key={key} value={key}>{choices[key]}</option>)}
      </select>
    </label>
  );
}

function Toggle({ name, controls, Icon }: { name: string; controls: Controls; Icon?: LucideIcon }) {
  const pressed = controls.params.get(name) === "1";
  return (
    <button className="filter-pick" aria-pressed={pressed}
      onClick={() => controls.change({ [name]: pressed ? "" : "1" })}>
      {Icon && <Icon size={15} />}{toggles[name]}
    </button>
  );
}

function ViewChoice({ params, change }: Controls) {
  const selected = params.get("view") || "grid";
  return (
    <div className="views" role="group" aria-label="浏览方式">
      {views.map(([key, label, Icon]) => (
        <button key={key} aria-label={label + "视图"} title={label + "视图"} aria-pressed={selected === key}
          onClick={() => change({ view: key, page: params.get("page") || "" })}>
          <Icon size={16} />
        </button>
      ))}
    </div>
  );
}

function labelFor(params: URLSearchParams, key: string) {
  const value = params.get(key) || "";
  if (key === "scope") return scopes[value as keyof typeof scopes] || value;
  if (key === "days") return ranges[value] || value;
  if (key === "author") return "@" + value;
  return toggles[key] || value;
}

function Active({ controls, keys }: { controls: Controls; keys: string[] }) {
  if (!keys.length) return null;
  return (
    <div className="active-filters">
      {keys.map(key => {
        const label = labelFor(controls.params, key);
        return <button key={key} aria-label={"移除筛选 · " + label} onClick={() => controls.change({ [key]: "" })}>
          {label}<X size={13} />
        </button>;
      })}
      <button className="reset" onClick={() => controls.change(reset)}>清除筛选</button>
    </div>
  );
}

function useFilterOptions(data: ProjectsDataset, fields: Options) {
  return useMemo(() => {
    const { months, tags } = archiveFor(data.items);
    return [
      ["category", "项目领域", fields],
      ["scope", "搜索范围", scopes],
      ["platform", "平台线索", options("全部平台", platforms)],
      ["skill", "功能线索", options("全部功能", features)],
      ["days", "最近发帖", ranges],
      ["month", "发帖月份（UTC）", options("全部月份", months.map(m => m.month).reverse())],
      ["tag", "社区标签", options("全部标签", tags.map(([name]) => name))],
    ] as [string, string, Options][];
  }, [data.items, fields]);
}

function FilterModal({ data, params, change, fields, close }: Props & { fields: Options; close: () => void }) {
  const [draft, setDraft] = useState(new URLSearchParams(params));
  function apply(changes: Options) {
    const next = new URLSearchParams(draft);
    for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key);
    setDraft(next);
  }
  const controls = { params: draft, change: apply };
  const choices = useFilterOptions(data, fields);
  const count = filterProjects(data.items, draft, Date.parse(data.updatedAt)).length;
  const partial = data.stage === "directory" ? searchesSummaries(draft) : data.isPartial;
  return (
    <Modal title="筛选项目" close={close} className="filter-modal">
      <div className="filter-content">
        <div className="multi-toggles">
          {Object.keys(toggles).map(key => <Toggle key={key} name={key} controls={controls} />)}
        </div>
        <div className="controls">
          {choices.concat([["sort", "结果顺序", order(draft)]]).map(([key, label, choices]) => (
            <div key={key}><span>{label}</span>
              <Choice name={key} label={label} choices={choices} controls={controls} />
            </div>
          ))}
        </div>
        {draft.has("author") && <button className="text-btn" onClick={() => apply({ author: "" })}>
          @{draft.get("author")} <X size={14} /></button>}
        <p>平台和功能按标题、摘要中提到的词筛选，详情请查看原帖。月份包含当月发过帖的项目，最近发帖以归档时间为基准。</p>
      </div>
      <div className="modal-actions">
        <button className="text-btn" onClick={() => apply(reset)}>重置筛选</button>
        <button className="btn primary" onClick={() => {
          change({ ...reset, ...Object.fromEntries(draft), page: "" });
          close();
        }}>{partial ? "应用筛选" : `查看 ${count.toLocaleString()} 个项目`} <ArrowRight size={16} /></button>
      </div>
    </Modal>
  );
}

export function Filters(props: Props) {
  const { data, params } = props;
  const [show, setShow] = useState(false);
  const keys = appliedFilters(params);
  const fields = useMemo(() => {
    const all = new Set([...categories, ...data.items.map(p => p.category)]);
    return options("全部领域", [...all]);
  }, [data.items]);
  return (
    <>
      <div className="filters">
        <div>
          <Choice name="category" label="项目领域" choices={fields} controls={props} />
          <Toggle name="repo" Icon={Github} controls={props} />
          <Toggle name="multi" Icon={Files} controls={props} />
          <Choice name="days" label="发布时间" Icon={CalendarDays} choices={ranges} controls={props} />
          <button className="filter-pick more" aria-label="筛选项目" aria-haspopup="dialog"
            onClick={event => { event.currentTarget.focus({ preventScroll: true }); setShow(true); }}>
            <SlidersHorizontal size={15} />筛选{keys.length > 0 && <b>{keys.length}</b>}
          </button>
        </div>
        <div>
          <Choice name="sort" label="排序" Icon={ArrowDownWideNarrow} choices={order(params)}
            className="sort" controls={props} />
          <ViewChoice {...props} />
        </div>
      </div>
      <Active controls={props} keys={keys} />
      {show && <FilterModal {...props} fields={fields} close={() => setShow(false)} />}
    </>
  );
}
