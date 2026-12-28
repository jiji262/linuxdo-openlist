import { useLayoutEffect, useState } from "react";
import { Moon, Search, Sun } from "lucide-react";
import { focusSearch, Link } from "../utils/navigation";
import { CompareEntry } from "./Selection";

const destinations = [
  ["/", "项目检索", "检索"],
  ["/discover", "发现", "发现"],
  ["/stats", "归档统计", "统计"],
];

function Theme() {
  const [dark, setDark] = useState(true);
  useLayoutEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  function toggle() {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    setDark(next);
    try {
      localStorage.setItem("openlist-theme", next ? "dark" : "light");
    } catch {
      // 禁用站点存储时仍可在当前页面切换。
    }
  }
  return (
    <button className="theme icon-btn" onClick={toggle} aria-label={dark ? "切换到浅色主题" : "切换到深色主题"}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

export function Navbar({ path }: { path: string }) {
  return (
    <header className="masthead">
      <div className="wrap">
        <div className="top">
          <Link className="brand" href="/" aria-label="OpenList 首页">
            <img src="/favicon.svg" alt="" width={38} height={38} />
            OpenList <small>LINUX DO</small>
          </Link>
          <nav aria-label="主导航">
            {destinations.map(([href, label, short]) => (
              <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
                <span>{label}</span><span className="short">{short}</span>
              </Link>
            ))}
          </nav>
          <div className="utilities">
            {path !== "/" && <button className="icon-btn nav-search" onClick={focusSearch}
              title="搜索项目（/）" aria-label="搜索项目"><Search size={18} /></button>}
            <Theme />
            <CompareEntry current={path === "/compare"} />
          </div>
        </div>
      </div>
    </header>
  );
}
