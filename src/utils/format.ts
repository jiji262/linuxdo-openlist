import type { RepoHost } from "../types";

// 与按发帖月份聚合的 UTC 口径一致，避免跨月的帖子在列表里变成次月。
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().slice(0, 16).replace("T", " ").replaceAll("-", ".");
}

export function formatShortDate(iso: string): string {
  return formatDateTime(iso).slice(0, 10);
}

export function formatRelativeTime(iso: string): string {
  const d = new Date(iso);
  const diffMs = Date.now() - d.getTime();
  if (Number.isNaN(diffMs)) return "";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "刚刚";
  if (mins < 60) return `${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} 个月前`;
  return `${Math.floor(months / 12)} 年前`;
}

export function formatCompactNumber(num: number): string {
  if (num >= 10000) {
    return `${(num / 10000).toFixed(1).replace(/\.0$/, "")}w`;
  }
  if (num >= 1000) {
    return `${(num / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return String(num);
}

const hosts: Record<RepoHost, string> = {
  github: "GitHub", gitee: "Gitee", gitlab: "GitLab", codeberg: "Codeberg",
  huggingface: "HuggingFace", greasyfork: "GreasyFork", npm: "NPM", pypi: "PyPI",
  crates: "Crates.io", docker: "DockerHub", other: "开源主页",
};

export function getHostLabel(host: RepoHost | null): string {
  return host && Object.hasOwn(hosts, host) ? hosts[host] : "社区原帖";
}
