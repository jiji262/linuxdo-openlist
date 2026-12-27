import type { ProjectItem } from "../types";

export function projectName(p: ProjectItem) {
  const start = p.title.toLowerCase().indexOf(p.name.toLowerCase());
  return start < 0 ? p.name : p.title.slice(start, start + p.name.length);
}

function withoutPrefix(text: string, name: string) {
  const cleaned = text.trim().replace(/^[【\[〖](?:开源推广|开源自荐|开源|推广|开源项目)[】\]〗]\s*/u, "");
  if (!cleaned.toLowerCase().startsWith(name.toLowerCase())) return cleaned;
  return cleaned.slice(name.length).replace(/^[，、,：:|\-—·\s]+/, "");
}

// 缺正文时尽量展示标题里的用途，原始摘要和完整标题始终在档案里可查。
export function introduction(p: ProjectItem) {
  const headline = withoutPrefix(p.title, p.name);
  const summary = withoutPrefix(p.summary, p.name);
  if (!summary || p.summary === p.title) return headline;
  if (headline.length >= 8 && !/^v?\d+\./i.test(headline)) return headline;
  const cleaned = summary.replace(/^项目介绍[，, ]+.*?项目地址[:：]\s*/, "").split(/\s+· GitHub\b/i)[0];
  return withoutPrefix(cleaned, p.name) || headline;
}

const illustrations: [RegExp, number][] = [
  [/便签|便利贴|笔记|剪贴板|待办|书签|note\b/i, 4],
  [/长截图|滚动截图|扫描|scanner/i, 1],
  [/视频|录屏|直播|相机|摄像/i, 2],
  [/翻译|聊天|对话|消息|chat\b/i, 5],
  [/截图|截屏|相册|图片|影像|snip\b/i, 0],
  [/音乐|语音|音频|听书|播客|耳机/i, 8],
  [/写作|文档|阅读|输入法|双拼|markdown|\brss\b/i, 3],
  [/远程桌面|桌面|鼠标|屏幕|macos|windows/i, 6],
  [/数据库|服务器|集群|部署|docker|网关|监控|云盘/i, 7],
];

const byCategory: Record<string, number> = {
  "AI 与 Agent": 5, "开发与效率": 3, "Web 与应用": 6, "桌面与移动": 6,
  "运维与自托管": 7, "脚本与扩展": 1, "影音与阅读": 8, "社区与综合": 4,
};

export function illustration(p: ProjectItem) {
  const match = illustrations.find(([pattern]) => pattern.test(p.title));
  return match?.[1] ?? byCategory[p.category] ?? 6;
}
