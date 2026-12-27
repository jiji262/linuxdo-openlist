import { useState } from "react";
import { ArrowRight, Info, Search, X } from "lucide-react";
import { searchTerms } from "../utils/catalog";
import { focusSearch, useCompact } from "../utils/navigation";
import { Modal } from "./Common";

const suggestions = ["截图 OCR", "远程桌面", "RSS 阅读", "自托管 笔记"];

interface QueryProps {
  query: string;
  onQuery: (query: string) => void;
}

function SearchBox({ query, onQuery }: QueryProps) {
  const compact = useCompact();
  function search() {
    const value = query.trim();
    onQuery(value);
    if (!value) return focusSearch();
    document.getElementById("results")?.focus({ preventScroll: true });
  }
  return (
    <form className="search" role="search" onSubmit={event => { event.preventDefault(); search(); }}>
      <Search size={22} />
      <input id="project-search" type="search" autoComplete="off" spellCheck={false}
        value={query} aria-label="搜索项目" aria-keyshortcuts="/ Meta+k Control+k"
        onChange={event => onQuery(event.target.value)}
        placeholder={compact ? "搜项目或用途，空格分词" : "搜索项目、用途、仓库或作者，空格分词"} />
      {query ?
        <button type="button" className="icon-btn" aria-label="清空搜索" onClick={() => {
          onQuery("");
          focusSearch();
        }}><X size={16} /></button> : <kbd>/</kbd>}
      <button type="submit" className="submit">搜索 <ArrowRight size={18} /></button>
    </form>
  );
}

export function HeroSection({ query, onQuery, count, partial }: QueryProps & { count: number; partial?: boolean }) {
  const [help, setHelp] = useState(false);
  const parts = searchTerms(query);
  return (
    <>
      <div className="query-row">
        <h1>找工具<em>.</em></h1>
        <SearchBox query={query} onQuery={onQuery} />
      </div>
      <div className="result-title">
        <div className="match-count">
          <strong role="status">{partial && <span>已载入 </span>}{count.toLocaleString()}<span> 个项目</span></strong>
          {parts.length > 1 && <button className="hint-info" onClick={() => setHelp(true)}>
            <span>同时包含 {query.trim().split(/\s+/).join(" 和 ")}</span><Info size={13} />
          </button>}
        </div>
        <div className="quick">
          <span>试试</span>
          {suggestions.map(q => <button key={q} onClick={() => onQuery(q)}>{q}</button>)}
        </div>
      </div>
      {help && <Modal title="搜索规则" close={() => setHelp(false)}>
        <div className="explanation">
          <p>用空格分隔关键词，一个项目需要包含全部关键词。它们可以分别出现在项目名、仓库、帖子标题、摘要、作者和标签里。</p>
          <p>例如「截图 OCR」会同时查找这两个词。筛选中的搜索范围可以限定为项目名与仓库、社区帖标题或发布者。</p>
          <p>按 / 或 ⌘ / Ctrl + K 聚焦搜索框。选中至少两个项目后，按 D 查看差异。</p>
        </div>
      </Modal>}
    </>
  );
}
