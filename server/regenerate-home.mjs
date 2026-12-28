import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { brotliDecompress } from "node:zlib";
import { neon } from "@neondatabase/serverless";
import { renderHome } from "./home.mjs";
import { loadSnapshot } from "./snapshot-store.mjs";

const decompress = promisify(brotliDecompress);
const readTimeoutMs = 30_000;

export async function regenerate(template, sql, render) {
  const saved = await loadSnapshot(sql, { initial: false, encoding: "br" });
  if (!saved) throw Error("暂无当前版本的快照");
  const data = JSON.parse((await decompress(saved.body)).toString("utf8"));
  if (new Date(saved.updatedAt).toISOString() !== data.updatedAt) throw Error("快照版本不匹配");
  return renderHome(template, data, render);
}

export function currentHome(template, render) {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw Error("未配置归档数据库");
  const sql = neon(url, { readOnly: true, fetchOptions: { signal: AbortSignal.timeout(readTimeoutMs) } });
  return regenerate(template, sql, render);
}

export async function serveHome(req, res, render) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  try {
    const template = await readFile(new URL("./home.html", import.meta.url), "utf8");
    const page = await currentHome(template, render);
    res.end(req.method === "HEAD" ? undefined : page);
  } catch {
    // 让平台保留上一版完整页面，不能把错误页作为成功结果缓存。
    console.error("[home] 后台刷新失败，保留已发布的首页");
    res.statusCode = 503;
    res.end();
  }
}
