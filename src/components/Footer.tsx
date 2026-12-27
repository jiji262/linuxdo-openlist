import { formatDateTime } from "../utils/format";
import { External } from "./Common";

export function Footer({ date }: { date?: string }) {
  return (
    <footer className="site-footer">
      <div>
        <b>LINUX DO OpenList</b>
        {date && <small>归档更新　<time dateTime={date}>{formatDateTime(date)} UTC</time></small>}
      </div>
      <div>
        <External href="https://linux.do/tag/2234-tag/2234">社区开源专区</External>
        <External href="https://github.com/jiji262/linuxdo-openlist">本站源码</External>
      </div>
    </footer>
  );
}
