import { useMemo, useState } from "react";
import { ArrowRight, ArrowUpRight, ChevronDown } from "lucide-react";
import type { ProjectsDataset } from "../types";
import { archiveFor } from "../utils/archive";
import { directoryHref } from "../utils/catalog";
import { formatShortDate } from "../utils/format";
import { Link } from "../utils/navigation";
import { Empty } from "./Common";

type Archive = ReturnType<typeof archiveFor>;
const recentMonths = 10;
const limits = { author: { short: 6, full: 20 }, tag: { short: 24, full: 40 } };
const filterHref = (key: string, value: string) => directoryHref(new URLSearchParams(), { [key]: value });

function Totals({ stats }: { stats: ProjectsDataset["stats"] }) {
  const metrics = [
    ["独立项目", stats.totalProjects, "/"],
    ["多帖项目", stats.multiPostProjectsCount, "/?multi=1"],
    ["收录仓库的项目", stats.withRepoCount, "/?repo=1"],
    ["社区帖子", stats.totalTopics, ""],
  ] as const;
  return (
    <div className="stats-row">
      {metrics.map(([label, value, href]) => {
        const contents = <>
          <span>{label}{href && <ArrowUpRight size={14} />}</span>
          <strong>{value.toLocaleString()}</strong>
        </>;
        return href ? <Link key={href} href={href}>{contents}</Link> : <div key={label}>{contents}</div>;
      })}
    </div>
  );
}

function Monthly({ months }: { months: Archive["months"] }) {
  const [field, choose] = useState<"count" | "projects">("count");
  const [all, expand] = useState(false);
  const [target, setTarget] = useState("");
  const visible = months.slice(all ? 0 : -recentMonths);
  const focus = visible.find(m => m.month === target) || visible.at(-1);
  if (!focus) return <Empty title="暂无月度归档" />;
  const max = Math.max(1, ...visible.map(t => t[field]));
  return (
    <section className="months">
      <div className="section-title">
        <h2>月度归档</h2>
        <div className="seg" role="group" aria-label="统计口径">
          <button aria-pressed={field === "count"} onClick={() => choose("count")}>社区帖</button>
          <button aria-pressed={field === "projects"} onClick={() => choose("projects")}>项目</button>
        </div>
      </div>
      <Link className="month-focus" href={filterHref("month", focus.month)}>
        <strong>{focus.month}</strong>
        <span>{focus.count} 篇帖子，涉及 {focus.projects} 个项目</span><ArrowRight size={15} />
      </Link>
      <div className="bar-chart">
        {visible.map(m => (
          <Link key={m.month} className={m === focus ? "highlight" : ""} href={filterHref("month", m.month)}
            aria-label={m.month + "，" + m.count + " 篇帖子，查看 " + m.projects + " 个项目"}
            onMouseEnter={() => setTarget(m.month)} onFocus={() => setTarget(m.month)}>
            <time dateTime={m.month}>{m.month}</time>
            <span className="track"><i style={{ width: (100 * m[field]) / max + "%" }} /></span>
            <span>{m[field]} {field === "count" ? "篇" : "个"}</span>
          </Link>
        ))}
      </div>
      <div className="chart-tail">
        {months.length > recentMonths && <button className="text-btn" aria-expanded={all}
          onClick={() => { expand(!all); setTarget(""); }}>
          {all ? "最近 " + recentMonths + " 个发帖月份" : "全部发帖月份"}<ChevronDown size={14} />
        </button>}
        <small>按 UTC 计月，同月内项目去重</small>
      </div>
    </section>
  );
}

function Rank({ rows, field }: { rows: Archive["tags"]; field: keyof typeof limits }) {
  const [all, expand] = useState(false);
  const authors = field === "author";
  const { short, full } = limits[field];
  return (
    <section className={authors ? "authors" : "popular-tags"}>
      <div className="section-title">
        <h2>{authors ? "活跃创作者" : "热门标签"}</h2>
        {rows.length > short &&
          <button className="text-btn" aria-expanded={all} onClick={() => expand(!all)}>
            {all ? "收起" : "展开"}<ChevronDown size={14} />
          </button>}
      </div>
      <div className={authors ? "rank-list" : "tag-links"}>
        {rows.slice(0, all ? full : short).map(([key, count], i) => (
          <Link key={key} href={filterHref(field, key)}>
            {authors && <small className="rank">{String(i + 1).padStart(2, "0")}</small>}
            <b>{authors ? "@" : "#"}{key}</b>
            <small>{count.toLocaleString()}{authors && " 个项目"}</small>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function InsightsSection({ data }: { data: ProjectsDataset }) {
  const archive = useMemo(() => data.isPartial ? null : archiveFor(data.items), [data]);
  const { totalAuthors, totalLikes, totalViews } = data.stats;
  return (
    <div className="insights">
      <div className="page-top">
        <div><h1 className="page-title">归档统计</h1>
          <p className="subtitle">按发帖月份、发布者或标签，回到对应的项目集合。</p></div>
        <time dateTime={data.updatedAt}>截至 {formatShortDate(data.updatedAt)} UTC</time>
      </div>
      <Totals stats={data.stats} />
      {!archive ? <p className="empty">月度明细与排行榜需要完整归档。</p> : <>
        <div className="stats-grid">
          <Rank rows={archive.authors} field="author" />
          <Monthly months={archive.months} />
        </div>
        <p className="archive-totals">
          归档收录了 {totalAuthors.toLocaleString()} 位创作者的项目，社区帖子累计获得
          {" "}{totalLikes.toLocaleString()} 次点赞、{totalViews.toLocaleString()} 次浏览。
        </p>
        <Rank rows={archive.tags} field="tag" />
      </>}
    </div>
  );
}
