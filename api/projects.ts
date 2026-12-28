import type { IncomingMessage, ServerResponse } from "node:http";
import { promisify } from "node:util";
import { brotliCompress, constants, gunzip, gzip } from "node:zlib";
import { neon } from "@neondatabase/serverless";
import { readArchive } from "../server/archive.mjs";
import { loadSnapshot } from "../server/snapshot-store.mjs";

type Sql = ReturnType<typeof neon<false, false>>;
type Encoding = "br" | "gzip" | "identity";
const encodings: Encoding[] = ["br", "gzip", "identity"];
const snapshotCache = "public, max-age=120, s-maxage=3600, stale-while-revalidate=300";
const fallbackCache = "public, max-age=0, s-maxage=60";
const quickCompression = { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } };
const streamThreshold = 4_000_000;

function negotiate(header: string): Encoding | undefined {
  const weights = new Map<string, number>();
  for (const entry of header.toLowerCase().split(",")) {
    const [coding, q = "1"] = entry.trim().split(/\s*;\s*q\s*=\s*/);
    const value = Number(q);
    weights.set(coding, value >= 0 && value <= 1 ? value : 0);
  }
  const wildcard = weights.get("*");
  const weight = (coding: Encoding) => weights.get(coding) ?? (coding === "identity" ? 0 : wildcard ?? 0);
  const best = encodings.filter(c => weight(c) > 0).sort((a, b) => weight(b) - weight(a))[0];
  if (best) return best;
  if (!weights.has("identity") && wildcard !== 0) return "identity";
}

async function liveResponse(sql: Sql, initial: boolean, encoding: Encoding) {
  const { dataset } = await readArchive(sql, initial);
  const json = Buffer.from(JSON.stringify(dataset));
  if (encoding === "br") return promisify(brotliCompress)(json, quickCompression);
  if (encoding === "gzip") return promisify(gzip)(json);
  return json;
}

async function responseBody(sql: Sql, initial: boolean, encoding: Encoding) {
  try {
    const saved = await loadSnapshot(sql, { initial, encoding });
    if (saved) {
      const body = encoding === "identity" ? await promisify(gunzip)(saved.body) : saved.body;
      return { body, source: "snapshot" };
    }
  } catch {
    console.warn("[api/projects] 快照读取失败，回退到在线归档");
  }
  return { body: await liveResponse(sql, initial, encoding), source: "live" };
}

export async function serveProjects(req: IncomingMessage, res: ServerResponse, sql: Sql) {
  const initial = new URL(req.url || "/", "http://localhost").searchParams.get("mode") === "initial";
  const encoding = negotiate(req.headers["accept-encoding"] ?? (initial ? "identity" : "gzip"));
  res.setHeader("Vary", "Accept-Encoding");
  if (!encoding) {
    res.statusCode = 406;
    res.end();
    return;
  }

  const { body, source } = await responseBody(sql, initial, encoding);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", source === "snapshot" ? snapshotCache : fallbackCache);
  res.setHeader("X-OpenList-Source", source);
  if (encoding !== "identity") res.setHeader("Content-Encoding", encoding);
  if (req.method === "HEAD") return res.end();
  // 仅在响应过大时走流式输出，避免超出函数缓冲上限。
  if (body.length > streamThreshold) {
    res.write(body);
    return res.end();
  }
  res.end(body);
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method && !["GET", "HEAD"].includes(req.method)) {
    res.statusCode = 405;
    res.setHeader("Allow", "GET, HEAD");
    res.end(JSON.stringify({ error: "Method Not Allowed" }));
    return;
  }
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    res.statusCode = 503;
    res.end(JSON.stringify({ error: "Neon DATABASE_URL not configured" }));
    return;
  }
  try {
    await serveProjects(req, res, neon(url));
  } catch {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: "Failed to query Neon database" }));
  }
}
