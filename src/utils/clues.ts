import type { ProjectItem } from "../types";

const platformRules: Record<string, RegExp> = {
  Windows: /windows|\bwin(?:[ .]?(?:7|8|10|11|32|64))?\b|\.exe\b/i,
  macOS: /\bmac(?:\s?os)?\b|苹果电脑|mac端|mac版/i,
  Linux: /\blinux\b(?![ ._-]?do)/i,
  Android: /安卓|android/i,
  iOS: /\bios\b|iphone|苹果手机/i,
  Web: /\bweb\b|网页端|浏览器端/i,
};
const featureRules: Record<string, RegExp> = {
  截图: /截图|截屏/, OCR: /ocr|文字识别/i, 长截图: /长截图|滚动截图|网页长截/,
  标注: /标注/, 贴图: /贴图/, 录屏: /录屏|屏幕录制/, 翻译: /翻译/, 离线: /离线/,
  剪贴板: /剪[切贴]板/, 自托管: /自部署|自托管|私有部署|self[- ]host/i,
  SSH: /\bssh\b/i, RSS: /\brss\b/i, 远程桌面: /远程桌面/, Docker: /\bdocker\b/i,
  命令行: /命令行|\bcli\b/i, 同步: /同步/, 插件: /插件|浏览器扩展/, 多语言: /多语言|多语种/,
};
export const platforms = Object.keys(platformRules);
export const features = Object.keys(featureRules);
const cache = new WeakMap<ProjectItem, { platforms: string[]; features: string[] }>();

// 摘要晚于卡片到达，先使用同一版完整原文提取出的筛选条件。
export function rememberClues(item: ProjectItem, found: ReturnType<typeof clues>) {
  if (!found.platforms.every(p => platforms.includes(p)) || !found.features.every(f => features.includes(f))) {
    throw Error("项目线索无效");
  }
  cache.set(item, found);
}

// 标题和摘要只能证明原文提过这些词，不能证明功能已经可用。
export function clues(p: ProjectItem) {
  const cached = cache.get(p);
  if (cached) return cached;
  const source = [p.title, p.summary, ...(p.posts ?? []).map(t => t.title)].join("\n");
  const found = {
    platforms: platforms.filter(key => platformRules[key].test(source)),
    features: features.filter(key => featureRules[key].test(source)),
  };
  cache.set(p, found);
  return found;
}

const contextLength = 36;
export function evidence(p: ProjectItem, feature: string) {
  if (!Object.hasOwn(featureRules, feature)) return null;
  const pattern = featureRules[feature];
  const post = p.posts?.find(t => pattern.test(t.title)) ?? (pattern.test(p.title) ? p : undefined);
  const source = post?.title ?? p.summary;
  const match = pattern.exec(source);
  if (!match) return null;
  const start = Math.max(0, match.index - contextLength);
  const end = Math.min(source.length, match.index + match[0].length + contextLength);
  const text = (start ? "…" : "") + source.slice(start, end) + (end < source.length ? "…" : "");
  return { text, keyword: match[0], post };
}
