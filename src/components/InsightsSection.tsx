import type { ProjectsDataset } from "../types";
import { directoryHref } from "../utils/catalog";
import { Link } from "../utils/navigation";
import { formatShortDate } from "../utils/format";

const filterHref = (key: string, value: string) => directoryHref(new URLSearchParams(), { [key]: value });
export function InsightsSection({ data }: { data: ProjectsDataset }) {
  const { stats } = data;
  const months = stats.monthlyCounts.slice(-10);
  const max = Math.max(1, ...months.map((m) => m.count));
  const metrics = [
    ["独立项目", stats.totalProjects],
    ["社区帖子", stats.totalTopics],
    ["多帖项目", stats.multiPostProjectsCount],
  ] as const;
  return (
    <section className="insights">
      <div className="folio">
        OPENLIST / ARCHIVE <span>截至 {formatShortDate(data.updatedAt)}</span>
      </div>
      <h1>归档统计</h1>
      <p className="lead">同一个项目的首发与更新，收进同一份档案。</p>
      <div className="kpis">
        {metrics.map(([label, n]) => (
          <div key={label}>
            <b>{n.toLocaleString()}</b>
            {label}
          </div>
        ))}
      </div>
      <div className="sheet">
        <section>
          <h2>月度社区发帖</h2>
          <p className="hint">选择月份，查看当月发过帖的项目。</p>
          <div className="bars">
            {months.map((m) => (
              <Link className="bar" key={m.month} href={filterHref("month", m.month)}>
                <time>{m.month}</time>
                <span>
                  <i style={{ width: (m.count / max) * 100 + "%" }} />
                </span>
                <small>{m.count} 篇</small>
              </Link>
            ))}
          </div>
        </section>
        <section>
          <h2>活跃创作者</h2>
          {stats.topAuthors.slice(0, 6).map((a) => (
            <Link className="author" key={a.username} href={filterHref("author", a.username)}>
              <b>@{a.username}</b>
              <small>{a.count} 个项目</small>
            </Link>
          ))}
        </section>
      </div>
      <p className="archive-totals">
        归档包含 {stats.withRepoCount.toLocaleString()} 个带仓库的项目，来自{" "}
        {stats.totalAuthors.toLocaleString()} 位创作者。社区帖子累计获得 {stats.totalLikes.toLocaleString()}{" "}
        次点赞、{stats.totalViews.toLocaleString()} 次浏览。
      </p>
      <section>
        <h2>热门标签</h2>
        <div className="tags">
          {stats.topTags.slice(0, 24).map((t) => (
            <Link key={t.name} href={filterHref("tag", t.name)}>
              #{t.name} <small>{t.count}</small>
            </Link>
          ))}
        </div>
      </section>
    </section>
  );
}
