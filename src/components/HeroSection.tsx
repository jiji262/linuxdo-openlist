import { Search } from "lucide-react";

interface Props {
  total: number;
  query: string;
  onQuery: (query: string) => void;
}
export function HeroSection({ total, query, onQuery }: Props) {
  return (
    <>
      <section className="index-hero">
        <div>
          <small>LINUX DO　/　PROJECT INDEX</small>
          <h1>开源项目索引</h1>
          <p>从 {total.toLocaleString()} 篇社区发布帖，找到项目和它的更新记录。</p>
        </div>
        <div className="folders" aria-hidden="true">
          <i />
          <i />
          <i>
            <span>OL / INDEX</span>
          </i>
        </div>
      </section>
      <label className="searchbar">
        <Search size={22} />
        <input
          id="project-search"
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="搜索项目、仓库、作者或标签"
          aria-label="搜索项目"
          autoComplete="off"
        />
        <kbd>/</kbd>
      </label>
    </>
  );
}
