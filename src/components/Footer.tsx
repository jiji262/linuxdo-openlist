import { formatShortDate } from "../utils/format";
export function Footer({ date }: { date?: string }) {
  return (
    <footer>
      <div>
        <b>LINUX DO OpenList</b>
        {date && <small>归档更新　{formatShortDate(date)}</small>}
      </div>
      <div>
        <a href="https://linux.do/tag/2234-tag/2234" target="_blank" rel="noreferrer">
          社区开源专区 ↗
        </a>
        <a href="https://github.com/jiji262/linuxdo-openlist" target="_blank" rel="noreferrer">
          本站源码 ↗
        </a>
      </div>
    </footer>
  );
}
