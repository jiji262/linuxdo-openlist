import { useMemo, useState } from "react";
import { ArrowRight, ArrowUpRight, BookOpen, RefreshCw, Shuffle } from "lucide-react";
import type { ProjectItem, ProjectsDataset } from "../types";
import { directoryHref, filterProjects, projectHref } from "../utils/catalog";
import { formatShortDate } from "../utils/format";
import { Link, navigate } from "../utils/navigation";
import { introduction, projectName } from "../utils/presentation";
import { Art, Empty } from "./Common";
import { Join } from "./Selection";

const collections = [
  { q: "截图 OCR", title: "截图之后，怎么提取文字？", tile: 0 },
  { q: "远程桌面", title: "换台设备，也能远程工作", tile: 6 },
  { q: "RSS 阅读", title: "把分散的订阅收进一处", tile: 3 },
  { q: "终端 SSH", title: "在终端里管理多台服务器", tile: 7 },
];
const featureLimit = 14;
const minFeaturePosts = 3;
const minRandomLikes = 5;
const previewCount = 3;
const hotCount = 6;

function PickList({ items, ranked = false }: { items: ProjectItem[]; ranked?: boolean }) {
  if (!items.length) return <p className="muted">暂时没有符合条件的项目。</p>;
  return (
    <div className="discover-list">
      {items.map((item, i) => (
        <article key={item.id}>
          {ranked && <small className="rank">{String(i + 1).padStart(2, "0")}</small>}
          <Link className="pick-title" href={projectHref(item)}>
            <Art item={item} />
            <div>
              <b>{projectName(item)}</b>
              <small>{ranked ? item.likes.toLocaleString() + " 赞" : formatShortDate(item.createdAt)}
                {" · "}{item.postCount} 篇帖子</small>
            </div>
          </Link>
          <Join item={item} compact />
        </article>
      ))}
    </div>
  );
}

function Feature({ item }: { item: ProjectItem }) {
  return (
    <article className="focus-story">
      <div>
        <div className="eyebrow"><BookOpen size={16} />项目特写　·　{item.postCount} 篇社区帖</div>
        <h2><Link href={projectHref(item)}>{projectName(item)}</Link></h2>
        <p>{introduction(item) || item.title}</p>
        <div className="actions">
          <Link className="btn primary" href={projectHref(item)}>读项目档案<ArrowRight size={16} /></Link>
          <Join item={item} label="加入对比" />
        </div>
      </div>
      <Art item={item} />
    </article>
  );
}

function Topics({ data }: { data: ProjectsDataset }) {
  const topics = useMemo(() => collections.map(t => ({
    ...t, count: filterProjects(data.items, new URLSearchParams({ q: t.q })).length,
  })), [data.items]);
  return (
    <section className="topic-section">
      <div className="section-title"><h2>按用途找工具</h2><small>按关键词匹配</small></div>
      <div className="collections">
        {topics.map(({ q, tile, title, count }) => (
          <Link key={q} href={directoryHref(new URLSearchParams(), { q })}>
            <Art tile={tile} />
            <div><b>{title}</b><small>{q}{!data.isPartial && " · " + count + " 个候选"}</small></div>
            <ArrowUpRight size={15} />
          </Link>
        ))}
      </div>
    </section>
  );
}

function Hot({ data }: { data: ProjectsDataset }) {
  const [recent, setRecent] = useState(true);
  const hot = useMemo(() => {
    const params = new URLSearchParams({ days: recent ? "30" : "", sort: "likes" });
    return filterProjects(data.items, params, Date.parse(data.updatedAt)).slice(0, hotCount);
  }, [data, recent]);
  return (
    <section>
      <div className="section-title">
        <h2>社区高赞</h2>
        <div className="seg" role="group" aria-label="高赞时间范围">
          <button aria-pressed={recent} onClick={() => setRecent(true)}>近 30 天</button>
          <button aria-pressed={!recent} onClick={() => setRecent(false)}>历史总榜</button>
        </div>
      </div>
      <p className="muted">{recent ? "近 30 天发过帖的项目" : "全部收录项目"}，按累计社区赞排序。</p>
      <PickList items={hot} ranked />
    </section>
  );
}

function selectStories(items: ProjectItem[]) {
  const sorted = filterProjects(items, new URLSearchParams());
  const stories = sorted.filter(p => p.postCount > 1);
  const highlights = stories.filter(p => p.repoUrl && p.postCount >= minFeaturePosts && p.firstCreatedAt !== p.createdAt);
  const candidates = highlights.length ? highlights : stories.length ? stories : sorted;
  const news = sorted.filter(p => p.postCount === 1).slice(0, previewCount);
  return { candidates: candidates.slice(0, featureLimit), stories, news };
}

function pickRandom(items: ProjectItem[]) {
  const withRepo = items.filter(p => p.repoUrl && p.likes >= minRandomLikes);
  const pool = withRepo.length ? withRepo : items;
  if (pool.length) navigate(projectHref(pool[Math.floor(Math.random() * pool.length)]));
}

export function Discovery({ data }: { data: ProjectsDataset }) {
  const [index, select] = useState(0);
  const { candidates, stories, news } = useMemo(() => selectStories(data.items), [data.items]);
  const feature = candidates[index] ?? candidates[0];
  if (!feature) return <Empty title="暂时没有收录的项目" />;
  const updates = stories.filter(p => p.id !== feature.id).slice(0, previewCount);
  return (
    <div className="discover">
      <div className="page-top">
        <div><h1 className="page-title">开源选读</h1><p className="subtitle">从具体用途、发布帖和后续讨论里找项目。</p></div>
        <div className="actions">
          <button className="btn" disabled={candidates.length < 2} onClick={() => select((index + 1) % candidates.length)}>
            <RefreshCw size={15} />换篇特写
          </button>
          <button className="btn primary" onClick={() => pickRandom(data.items)}><Shuffle size={16} />随机看一个</button>
        </div>
      </div>
      <div className="feature-grid">
        <Feature item={feature} />
        <section className="updates">
          <div className="section-title">
            <h2>近期有后续</h2><Link className="text-btn" href="/?multi=1">全部 <ArrowRight size={14} /></Link>
          </div>
          <PickList items={updates} />
        </section>
      </div>
      <Topics data={data} />
      <div className="discover-duo">
        <section>
          <div className="section-title">
            <h2>新作速览</h2><Link className="text-btn" href="/">项目目录 <ArrowRight size={14} /></Link>
          </div>
          <p className="muted">按首次发帖时间选取近期单帖项目。</p>
          <PickList items={news} />
        </section>
        {!data.isPartial && <Hot data={data} />}
      </div>
    </div>
  );
}
