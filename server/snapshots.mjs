import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const compressBr = promisify(brotliCompress);
const compressGzip = promisify(gzip);
const bestText = {
  params: {
    [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
    [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
  },
};
export const recentLimit = 72;
export const popularLimit = 16;

// 完整列表已按发帖时间倒序排列，首批保留这个顺序并去除重叠项目。
function firstPage(items) {
  const popular = items.filter(p => p.repoUrl != null)
    .sort((a, b) => b.likes - a.likes)
    .slice(0, popularLimit);
  const selected = new Set([...items.slice(0, recentLimit), ...popular]);
  return items.filter(p => selected.has(p));
}

async function compress(data) {
  const json = Buffer.from(JSON.stringify(data));
  const [br, gzip] = await Promise.all([
    compressBr(json, bestText),
    compressGzip(json, { level: constants.Z_BEST_COMPRESSION }),
  ]);
  return { br, gzip };
}

function checkCounts(items, stats) {
  const projects = new Set();
  let topics = 0;
  for (const item of items) {
    if (!Number.isSafeInteger(item.id) || item.postCount !== (item.posts?.length || 1)) {
      throw Error("归档包含无效项目或不完整的帖子");
    }
    projects.add(item.id);
    topics += item.postCount;
  }
  if (projects.size !== items.length || topics !== stats.totalTopics) {
    throw Error("归档项目重复或帖子计数不一致");
  }
}

export async function buildSnapshots(dataset) {
  const { items, stats, ...meta } = dataset;
  if (meta.isPartial || !Number.isFinite(Date.parse(meta.updatedAt)) || !items?.length ||
      items.length !== stats?.totalProjects) throw Error("归档版本或项目计数无效");
  checkCounts(items, stats);
  const initial = await compress({ ...meta, isPartial: true, stats, items: firstPage(items) });
  const full = await compress(dataset);
  return { initial, full };
}
