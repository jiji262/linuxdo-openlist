import { useMemo, useState } from "react";
import type { ProjectItem, ProjectsDataset } from "../types";
import { formatShortDate } from "../utils/format";
import { projectHref } from "../utils/catalog";
import { Link, navigate } from "../utils/navigation";

const RECENT_DAYS = 30;
const DAY_MS = 86_400_000;
function ProjectBrief({ item }: { item: ProjectItem }) {
  return (
    <Link href={projectHref(item)} className="brief">
      <small>{item.category}</small>
      <h3>{item.name}</h3>
      <p>{item.summary || item.title}</p>
    </Link>
  );
}
function HotList({ items }: { items: ProjectItem[] }) {
  const [recent, setRecent] = useState(true);
  const ranked = useMemo(() => {
    const cutoff = Date.now() - RECENT_DAYS * DAY_MS;
    return items
      .filter((p) => p.repoUrl && (!recent || Date.parse(p.createdAt) >= cutoff))
      .sort((a, b) => b.likes - a.likes)
      .slice(0, 6);
  }, [items, recent]);
  return (
    <section>
      <div className="titlebar">
        <h2>社区高赞</h2>
        <div className="filters">
          {[true, false].map((value) => (
            <button key={String(value)} aria-pressed={recent === value} onClick={() => setRecent(value)}>
              {value ? "近 30 天" : "历史总榜"}
            </button>
          ))}
        </div>
      </div>
      {ranked.length ? (
        <div className="briefs">
          {ranked.map((p) => (
            <ProjectBrief key={p.id} item={p} />
          ))}
        </div>
      ) : (
        <p className="empty">当前归档在这段时间内暂无带仓库的项目。</p>
      )}
    </section>
  );
}
function pickRandom(items: ProjectItem[]) {
  const candidates = items.filter((p) => p.repoUrl && p.likes >= 5);
  const pool = candidates.length ? candidates : items;
  if (pool.length) navigate(projectHref(pool[Math.floor(Math.random() * pool.length)]));
}
export function Discovery({ data }: { data: ProjectsDataset }) {
  const sorted = useMemo(
    () => [...data.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.items],
  );
  const stories = sorted.filter((p) => p.postCount > 1);
  const feature =
    sorted.find((p) => p.repoSlug?.toLowerCase() === "kunkundi/crossdesk") ?? stories[0] ?? sorted[0];
  const followups = stories.filter((p) => p.id !== feature?.id).slice(0, 3);
  const isCrossDesk = feature?.repoSlug?.toLowerCase() === "kunkundi/crossdesk";
  return (
    <section className="journal">
      <div className="folio">
        LINUX DO 社区开源项目选读 <time>{formatShortDate(data.updatedAt)}</time>
      </div>
      <div className="mast">
        <h1>OpenList</h1>
        <span>开源刊物</span>
      </div>
      {feature && (
        <div className="spread">
          <Link href={projectHref(feature)} className="cover">
            <small>项目特写　/　{isCrossDesk ? "远程桌面" : feature.category}</small>
            <span className="cover-art" aria-hidden="true">
              <i />
              <i />
            </span>
            <div>
              <h2>{feature.name}</h2>
              <p>
                {isCrossDesk ? "跨平台远程桌面" : feature.category} · 阅读 {feature.postCount} 篇社区帖　↗
              </p>
            </div>
          </Link>
          <section className="feed">
            <h2>近期有后续</h2>
            {followups.length ? (
              followups.map((p) => (
                <Link href={projectHref(p)} key={p.id}>
                  <small>
                    {formatShortDate(p.createdAt)}　/　{p.postCount} 篇关联帖
                  </small>
                  <h3>{p.name}　↗</h3>
                </Link>
              ))
            ) : (
              <p>暂无其他多帖项目。</p>
            )}
          </section>
        </div>
      )}
      <div className="titlebar">
        <h2>新作速览</h2>
        <Link href="/">浏览项目目录 →</Link>
      </div>
      <div className="briefs">
        {sorted.slice(0, 3).map((p) => (
          <ProjectBrief key={p.id} item={p} />
        ))}
      </div>
      <HotList items={sorted} />
      {sorted.length > 0 && (
        <button className="random" onClick={() => pickRandom(sorted)}>
          随机读一个项目 ↗
        </button>
      )}
    </section>
  );
}
