import { useState, type ReactNode } from "react";
import type { ProjectItem } from "../types";
import { formatDateTime } from "../utils/format";
import { directoryHref } from "../utils/catalog";
import { Link } from "../utils/navigation";

function Outside({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children} ↗
    </a>
  );
}
function Resources({ item }: { item: ProjectItem }) {
  const [copied, setCopied] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(item.repoUrl!);
      setCopied("已复制");
    } catch {
      setCopied("请手动复制下方地址");
    }
  }
  return (
    <>
      <div className="actions">
        {item.repoUrl && <Outside href={item.repoUrl}>打开开源仓库</Outside>}
        <Outside href={item.topicUrl}>阅读社区原帖</Outside>
        {item.demoUrl && <Outside href={item.demoUrl}>体验或文档</Outside>}
      </div>
      <section className="resources">
        <h2>项目链接</h2>
        {item.repoUrl ? (
          <div>
            <Outside href={item.repoUrl}>{item.repoSlug || item.repoUrl}</Outside>
            <button onClick={copy}>复制地址</button>
            <small role="status">{copied}</small>
            {copied.startsWith("请") && <code>{item.repoUrl}</code>}
          </div>
        ) : (
          <p>尚未收录仓库地址，可前往社区原帖查看。</p>
        )}
        {item.extraRepos?.map((link) => (
          <div key={link}>
            <Outside href={link}>{link}</Outside>
          </div>
        ))}
      </section>
    </>
  );
}
function Timeline({ item }: { item: ProjectItem }) {
  const posts = item.posts?.length ? [...item.posts] : [{ ...item, authorUsername: item.author.username }];
  posts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <section className="timeline">
      <h2>
        社区帖子 <small>{posts.length} 篇</small>
      </h2>
      {posts.map((post, index) => (
        <article key={post.id}>
          <small>
            {formatDateTime(post.createdAt)}　·　
            {index === posts.length - 1 ? "首发帖" : index === 0 ? "最新帖" : "迭代帖"}
          </small>
          <h3>
            <Outside href={post.topicUrl}>{post.title}</Outside>
          </h3>
          <small>
            @{post.authorUsername}　·　{post.likes} 赞　·　{post.replies} 回复　·　{post.views} 浏览
          </small>
        </article>
      ))}
    </section>
  );
}
export function ProjectDetail({ item }: { item: ProjectItem }) {
  const from: string = history.state?.from || "/";
  const back = from.startsWith("/?") || from === "/discover" ? from : "/";
  return (
    <article className="detail">
      <Link
        className="back"
        href={back}
        onClick={(e) => {
          if (history.state?.from === back && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
            e.preventDefault();
            history.back();
          }
        }}
      >
        ← {back === "/discover" ? "返回发现" : "返回项目索引"}
      </Link>
      <div className="folio">
        {item.category}
        <small>PROJECT / {item.id}</small>
      </div>
      <h1>{item.name}</h1>
      <p className="lead">{item.title}</p>
      <Resources item={item} />
      <div className="sheet">
        <div>
          <section className="intro">
            <h2>项目介绍</h2>
            <p>{item.summary || item.title}</p>
            {item.image && (
              <img
                loading="lazy"
                src={item.image}
                referrerPolicy="no-referrer"
                alt={item.name + " 项目配图"}
                onError={(e) => (e.currentTarget.hidden = true)}
              />
            )}
          </section>
          <Timeline item={item} />
        </div>
        <aside className="facts">
          <h2>项目档案</h2>
          <dl>
            <dt>发布者</dt>
            <dd>
              <Outside href={"https://linux.do/u/" + encodeURIComponent(item.author.username)}>
                @{item.author.username}
              </Outside>
            </dd>
            <dt>首次发布</dt>
            <dd>{formatDateTime(item.firstCreatedAt || item.createdAt)}</dd>
            <dt>最新发帖</dt>
            <dd>{formatDateTime(item.createdAt)}</dd>
            <dt>最近互动</dt>
            <dd>{formatDateTime(item.bumpedAt)}</dd>
            <dt>社区反馈</dt>
            <dd>
              {item.likes.toLocaleString()} 赞 · {item.replies.toLocaleString()} 回复 ·{" "}
              {item.views.toLocaleString()} 浏览
            </dd>
          </dl>
          <div className="tags">
            {item.tags.map((tag) => (
              <Link key={tag} href={directoryHref(new URLSearchParams(), { tag })}>
                #{tag}
              </Link>
            ))}
          </div>
        </aside>
      </div>
    </article>
  );
}
