import { ArrowUpRight } from "lucide-react";
import type { ProjectItem } from "../types";
import { Link } from "../utils/navigation";
import { projectHref } from "../utils/catalog";
import { formatShortDate } from "../utils/format";

export function ProjectCard({ item }: { item: ProjectItem }) {
  const href = projectHref(item);
  return (
    <article className="project-row">
      <span className="stamp" aria-hidden="true">
        {Array.from(item.name).slice(0, 2).join("").toUpperCase()}
      </span>
      <div className="project-text">
        <Link className="project-name" href={href}>
          {item.name}
        </Link>
        <p>{item.summary || item.title}</p>
      </div>
      <span className="row-category">{item.category}</span>
      <time dateTime={item.createdAt}>{formatShortDate(item.createdAt)}</time>
      <a
        className="row-out"
        href={item.repoUrl || item.topicUrl}
        target="_blank"
        rel="noreferrer"
        title={item.repoUrl ? "打开开源仓库" : "阅读社区原帖"}
        aria-label={item.name + (item.repoUrl ? " 开源仓库" : " 社区原帖")}
      >
        <ArrowUpRight size={16} />
      </a>
    </article>
  );
}
