# LINUX DO OpenList

> 完整收录 [LINUX DO 社区 `#开源推广#` 标签下](https://linux.do/tag/2234-tag/2234) 的全部开源项目发布帖，自动识别并合并同项目重复/迭代帖，清晰整理项目创建时间、功能介绍、对应的开源仓库地址与关联讨论帖时间线。

## 核心特性

- **全量归档与同项目多帖去重关联**：解析 `#开源推广#` 下的全部历史话题（5,645+ 篇），基于规范化仓库地址与作者+项目名亲和度算法合并为独立开源项目条目（4,800+ 个），并将同一项目的首发帖、版本更新帖全部关联在同一卡片详情时间线中。
- **Neon 归档与压缩快照**。项目、关联帖子、统计和同步日志保存在 Neon Postgres。查询接口优先返回与当前统计版本一致的 Brotli 或 gzip 快照，浏览器缓存 2 分钟，CDN 缓存 1 小时。快照缺失或过期时在线查询。
- **每日增量同步**。Vercel Cron 每天按 `0 2 * * *` 调度。同步完成后将首批和全量快照一起发布到 `project_snapshots`，仅保留最新版本。本地 `pnpm sync` 走相同流程。
- **项目索引与发现**：首页支持检索、筛选和清单 / 卡片视图，独立发现页展示项目特写、后续更新和高赞作品。项目档案可分享，归档统计可按月份、作者和标签进入目录，全站支持明暗主题。

## 本地运行与数据库同步

```bash
pnpm install
pnpm dev

# 仅新库首次全量导入。已有业务库跳过这步，避免清空现有项目和帖子
pnpm db:seed

# 首次启用或手动重建快照时运行。只读现有项目和统计，仅写入独立快照表
node --env-file=.env.local scripts/build-snapshots.mjs

# 增量同步最新 #开源推广# 帖子并自动去重合并至 Neon
LINUXDO_COOKIE="..." pnpm sync

# 构建生产包
pnpm build
```

## 技术栈

- **React 19 + TypeScript + Vite 6 + Tailwind CSS v4**
- **Neon Serverless Postgres (`@neondatabase/serverless`)**
- **Vercel Serverless Functions & Vercel Cron Jobs**
