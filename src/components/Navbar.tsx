import { useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Link } from "../utils/navigation";

const destinations = [
  ["/", "项目索引"],
  ["/discover", "发现"],
  ["/stats", "归档统计"],
];
export function Navbar({ path }: { path: string }) {
  const [dark, setDark] = useState(document.documentElement.classList.contains("dark"));
  function toggle() {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    setDark(next);
    try {
      localStorage.setItem("openlist-theme", next ? "dark" : "light");
    } catch {}
  }
  return (
    <header className="top">
      <Link className="brand" href="/" aria-label="OpenList 首页">
        <img src="/favicon.svg" alt="" />
        OpenList <small>LINUX DO</small>
      </Link>
      <nav aria-label="主导航">
        {destinations.map(([href, label]) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
            {label}
          </Link>
        ))}
        <button className="theme" onClick={toggle} aria-label={dark ? "切换到浅色主题" : "切换到深色主题"}>
          {dark ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </nav>
    </header>
  );
}
