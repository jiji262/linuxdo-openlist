import type { ProjectItem } from "../types";
import { projectHref } from "../utils/catalog";
import { clues } from "../utils/clues";
import { formatShortDate } from "../utils/format";
import { illustration, introduction, projectName } from "../utils/presentation";
import { Link } from "../utils/navigation";
import { Action, Art, Badge, Badges, Highlight, Metrics } from "./Common";
import { Join, useSelection } from "./Selection";

type ProjectProps = { item: ProjectItem; terms: string[] };

function ResultName({ item, terms }: ProjectProps) {
  const name = projectName(item);
  const brief = introduction(item) || "@" + item.author.username + " · " + item.category;
  return (
    <div className="info">
      <h2><Link className="name" href={projectHref(item)} title={name}>
        <Highlight text={name} terms={terms} />
      </Link></h2>
      <p title={brief}><Highlight text={brief} terms={terms} /></p>
    </div>
  );
}

function Cover({ item }: { item: ProjectItem }) {
  return (
    <Link className="open-mark" href={projectHref(item)} tabIndex={-1} aria-label={"查看 " + projectName(item)}>
      <Art item={item} />
    </Link>
  );
}

export function ProjectCard({ item, terms, position }: ProjectProps & { position: number }) {
  const { picks } = useSelection();
  return (
    <article className={"card tint" + illustration(item) + (picks.includes(item) ? " selected" : "")}>
      <div className="card-head">
        <span className="ticket">{String(position).padStart(2, "0")}</span>
        <Cover item={item} />
        <Join item={item} />
      </div>
      <div className="card-body">
        <ResultName item={item} terms={terms} />
        <Badges item={item} />
        <div className="card-foot">
          <Metrics item={item} />
          <time dateTime={item.createdAt}>{formatShortDate(item.createdAt)}</time>
          <Action item={item} />
        </div>
      </div>
    </article>
  );
}

function Row({ item, terms }: ProjectProps) {
  const { picks } = useSelection();
  const platforms = clues(item).platforms;
  return (
    <article className={"row" + (picks.includes(item) ? " selected" : "")}>
      <Join item={item} compact />
      <Cover item={item} />
      <ResultName item={item} terms={terms} />
      <div className="platforms">
        {platforms.length ? platforms.slice(0, 2).map(t => <Badge key={t} kind="platform" value={t} />) : "未提及"}
      </div>
      <div className="community"><Metrics item={item} /><small>{item.postCount} 篇帖子</small></div>
      <time dateTime={item.createdAt}>{formatShortDate(item.createdAt)}</time>
      <Action item={item} />
      <div className="mobile-meta">
        <span>{platforms[0] || item.category}</span>
        <span>{formatShortDate(item.createdAt)}</span><span>{item.postCount} 帖</span>
      </div>
    </article>
  );
}

export function ProjectList({ items, terms }: { items: ProjectItem[]; terms: string[] }) {
  return (
    <div className="project-list">
      <div className="table-head" aria-hidden>
        <span>对比</span><span>项目与用途</span><span>提及平台</span>
        <span>社区反馈</span><span>最新发帖</span><span>直达</span>
      </div>
      {items.map(item => <Row key={item.id} item={item} terms={terms} />)}
    </div>
  );
}
