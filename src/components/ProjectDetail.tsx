import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpDown, ChevronDown, Copy, GitFork, Github, Image, Link2 } from "lucide-react";
import type { ProjectItem } from "../types";
import { projectPosts } from "../utils/archive";
import { directoryHref, projectHref, projectId, searchTerms } from "../utils/catalog";
import { formatDateTime } from "../utils/format";
import { Back, Link } from "../utils/navigation";
import { introduction, projectName } from "../utils/presentation";
import { Art, Badges, External, Highlight, Metrics } from "./Common";
import { Join } from "./Selection";

type Props = { item: ProjectItem };
type ContentProps = Props & { terms: string[]; compact?: boolean };
const resetDelay = 2500;

function CopyLink({ href, share = false }: { href: string; share?: boolean }) {
  const [state, setState] = useState<"idle" | "done" | "manual">("idle");
  useEffect(() => {
    if (state !== "done") return;
    const timer = setTimeout(() => setState("idle"), resetDelay);
    return () => clearTimeout(timer);
  }, [state]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(href);
      setState("done");
    } catch {
      setState("manual");
    }
  }
  const label = share ? "复制档案链接" : "复制仓库地址";
  return (
    <>
      <button className={share ? "btn share" : "text-btn"} title={label} aria-label={label} onClick={copy}>
        {share ? <Link2 size={16} /> : <><Copy size={14} />复制地址</>}
      </button>
      {state === "done" && <small role="status">已复制</small>}
      {state === "manual" && <label className="manual-copy">请手动复制
        <input readOnly onFocus={e => e.target.select()} value={href} />
      </label>}
    </>
  );
}

export function Resources({ item, compact = false }: Props & { compact?: boolean }) {
  return (
    <div className="actions">
      {item.repoUrl && <External className="btn primary" href={item.repoUrl}>
        {item.repoHost === "github" ? <Github size={15} /> : <GitFork size={15} />}打开仓库
      </External>}
      <External className={"btn" + (!item.repoUrl ? " primary" : "")} href={item.topicUrl}>社区原帖</External>
      {compact ? <Link className="text-btn" href={projectHref(item)}>完整档案<ArrowRight size={15} /></Link> :
        <><Join item={item} label="加入对比" /><CopyLink share href={location.origin + projectHref(item)} /></>}
    </div>
  );
}

function ProjectImage({ item }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!item.image || !/^https?:\/\//i.test(item.image)) return null;
  return (
    <div className="project-image">
      <button className="text-btn" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <Image size={15} />{expanded ? "收起" : "展开"}原帖配图<ChevronDown size={14} />
      </button>
      {expanded && (failed ? <p>配图暂时无法加载，请前往原帖查看。</p> :
        <img loading="lazy" src={item.image} referrerPolicy="no-referrer" alt={projectName(item) + " 原帖配图"}
          onError={() => setFailed(true)} />)}
    </div>
  );
}

export function SourceInfo({ item, terms, compact }: ContentProps) {
  return (
    <section className="source-info">
      <div className="section-title">
        <h2>{compact ? "原帖线索" : "社区记录"}</h2>
        {!compact && <Metrics item={item} more />}
      </div>
      <p><Highlight terms={terms} text={item.summary || item.title} /></p>
      <div className="source-credit">
        <span>{item.summary && item.summary !== item.title ? "归档摘要" : "原帖标题"}</span>
        <External href={item.topicUrl}>最新原帖</External>
      </div>
      {!compact && <ProjectImage item={item} />}
    </section>
  );
}

export function Timeline({ item, terms, compact }: ContentProps) {
  const [oldest, setOldest] = useState(false);
  const posts = projectPosts(item);
  const list = compact ? posts.slice(0, 2) : oldest ? [...posts].reverse() : posts;
  return (
    <section className="timeline">
      <div className="section-title">
        <h2>社区时间线 <small>{posts.length} 篇</small></h2>
        {!compact && posts.length > 1 &&
          <button className="text-btn" onClick={() => setOldest(!oldest)}>
            <ArrowUpDown size={14} />{oldest ? "最早在前" : "最新在前"}
          </button>}
      </div>
      {list.map(post => (
        <article key={post.id}>
          <div>
            <time dateTime={post.createdAt}>{formatDateTime(post.createdAt)}</time>
            <b>{post === posts.at(-1) ? "首发帖" : post === posts[0] ? "最新帖" : "迭代帖"}</b>
          </div>
          <h3><External href={post.topicUrl}>
            <span><Highlight terms={terms} text={post.title} /></span>
          </External></h3>
          <small>@{post.authorUsername}　·　{post.likes} 赞　·　{post.replies} 回复　·　{post.views} 浏览</small>
        </article>
      ))}
      {compact && posts.length > list.length && <Link className="text-btn" href={projectHref(item)}>
        查看全部 {posts.length} 篇帖子 <ArrowRight size={15} /></Link>}
    </section>
  );
}

function ProjectLinks({ item }: Props) {
  return (
    <section className="resources">
      <h2>项目链接</h2>
      {item.repoUrl ?
        <div><External href={item.repoUrl}><span>{item.repoSlug || item.repoUrl}</span></External>
          <CopyLink href={item.repoUrl} /></div> :
        <p>尚未收录仓库地址，可前往社区原帖查看。</p>}
      {item.demoUrl && <External href={item.demoUrl}>体验或文档</External>}
      {item.extraRepos?.map(link => <External key={link} href={link}><span>{link}</span></External>)}
    </section>
  );
}

function Facts({ item }: Props) {
  const filter = (values: Record<string, string>) => directoryHref(new URLSearchParams(), values);
  const author = item.author.username;
  return (
    <aside className="facts">
      <section>
        <h2>项目档案</h2>
        <dl>
          <dt>发布者</dt>
          <dd><Link href={filter({ author })}>@{author}</Link>
            <External href={"https://linux.do/u/" + encodeURIComponent(author)}>
              <span className="sr-only">社区主页</span>
            </External>
          </dd>
          <dt>项目领域</dt><dd><Link href={filter({ category: item.category })}>{item.category}</Link></dd>
          <dt>首次发帖</dt><dd>{formatDateTime(item.firstCreatedAt || item.createdAt)}</dd>
          <dt>最新发帖</dt><dd>{formatDateTime(item.createdAt)}</dd>
          <dt>最近互动</dt><dd>{formatDateTime(item.bumpedAt)}</dd>
        </dl>
        {item.tags.length > 0 && <div className="badges">
          {item.tags.map(tag => <Link key={tag} className="badge" href={filter({ tag })}>#{tag}</Link>)}
        </div>}
      </section>
      <ProjectLinks item={item} />
      <small>时间均按 UTC 展示。功能线索提取自归档标题和摘要，请在原帖核实。</small>
    </aside>
  );
}

export function ProjectDetail({ item }: Props) {
  const from = new URL(history.state?.from || "/", location.origin);
  const terms = searchTerms(from.searchParams.get("q") || "");
  return (
    <article className="page detail">
      <div className="topline"><Back /><span>社区档案 / {projectId(item)}</span></div>
      <div className="profile">
        <Art item={item} />
        <div>
          <small>{item.category}　·　{item.postCount} 篇社区帖</small>
          <h1>{projectName(item)}</h1>
        </div>
        <p>{introduction(item) || item.title}</p>
        <Badges item={item} limit={6} />
        <Resources item={item} />
      </div>
      <div className="sheet">
        <div>
          <SourceInfo item={item} terms={terms} />
          <Timeline item={item} terms={terms} />
        </div>
        <Facts item={item} />
      </div>
    </article>
  );
}
