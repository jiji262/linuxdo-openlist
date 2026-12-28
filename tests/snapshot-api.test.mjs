import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { brotliCompressSync, brotliDecompressSync, gzipSync, gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import handler, { serveProjects } from "../api/projects.ts";

const fallback = JSON.parse(readFileSync(new URL("../public/data/initial.json", import.meta.url)));
const json = Buffer.from(JSON.stringify({ ...fallback, dataSource: "neon-postgres" }));
const br = brotliCompressSync(json);
const gzip = gzipSync(json);

function response() {
  return {
    headers: {}, statusCode: 200,
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    end(body) { this.body = body; },
  };
}

async function request(sql, accepted, opts = {}) {
  const req = { url: "/api/projects?mode=initial", method: "GET", ...opts, headers: { "accept-encoding": accepted } };
  const res = response();
  await serveProjects(req, res, sql);
  return res;
}

function snapshot(bytes) {
  const checksums = {
    initial_br: createHash("sha256").update(br).digest("hex"),
    initial_gzip: createHash("sha256").update(gzip).digest("hex"),
  };
  return async () => [{ checksums, payload: bytes.toString("base64"), updatedAt: new Date(fallback.updatedAt) }];
}

test("快照命中不查项目表，直接返回预压缩字节，缓存按编码区分", async () => {
  const res = await request(snapshot(br), "gzip, deflate, br, zstd");
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["x-openlist-source"], "snapshot");
  assert.equal(res.headers["content-encoding"], "br");
  assert.equal(res.headers.vary, "Accept-Encoding");
  assert.match(res.headers["cache-control"], /s-maxage=/);
  assert.deepEqual(res.body, br);
});

test("尊重 gzip、q 值与禁止压缩的客户端，HEAD 不返回正文", async () => {
  for (const accepted of ["gzip", "gzip, br;q=0", "br;q=0.5, gzip;q=1", "GZIP, *;q=0"]) {
    const res = await request(snapshot(gzip), accepted);
    assert.equal(res.headers["content-encoding"], "gzip");
    assert.deepEqual(res.body, gzip);
  }
  const plain = await request(snapshot(gzip), "identity");
  assert.equal(plain.headers["content-encoding"], undefined);
  assert.deepEqual(plain.body, json);
  const noEncoding = await request(snapshot(gzip), undefined);
  assert.equal(noEncoding.headers["content-encoding"], undefined);
  assert.ok(noEncoding.body.equals(json));
  const head = await request(snapshot(br), "br", { method: "HEAD" });
  assert.equal(head.headers["content-encoding"], "br");
  assert.equal(head.body, undefined);
  assert.equal((await request(snapshot(br), "*;q=0")).statusCode, 406);
});

test("压缩包被截断或内容损坏时回退在线归档，不向 CDN 发布坏快照", async () => {
  const altered = Buffer.from(gzip);
  altered[altered.length - 1] ^= 1;
  for (const [bytes, encoding, decode] of [[br.subarray(0, -1), "br", brotliDecompressSync], [altered, "gzip", gunzipSync]]) {
    const sql = snapshot(bytes);
    sql.query = () => ({});
    sql.transaction = async () => [[{
      version: fallback.updatedAt, updated_at: fallback.updatedAt, stats: fallback.stats,
    }], fallback.items];
    const res = await request(sql, encoding);
    assert.equal(res.headers["x-openlist-source"], "live");
    assert.match(res.headers["cache-control"], /s-maxage=60$/);
    assert.equal(JSON.parse(decode(res.body)).items.length, fallback.items.length);
  }
});

test("缺失、过期或读取异常时返回最新在线归档，保留首批和完整模式", async () => {
  const meta = { version: fallback.updatedAt, updated_at: fallback.updatedAt, stats: fallback.stats };
  for (const url of ["/api/projects?mode=initial", "/api/projects"]) {
    const sql = url.includes("?") ? async () => [] : async () => { throw Error("读取快照失败"); };
    sql.query = () => ({});
    sql.transaction = async () => [[meta], fallback.items];
    const res = await request(sql, "gzip", { url });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["x-openlist-source"], "live");
    const data = JSON.parse(gunzipSync(res.body));
    assert.equal(data.dataSource, "neon-postgres");
    assert.equal(Boolean(data.isPartial), url.includes("?"));
    assert.equal(data.items.length, fallback.items.length);
  }
});

test("非读取方法仍返回 405", async () => {
  const res = response();
  await handler({ method: "POST", headers: {} }, res);
  assert.equal(res.statusCode, 405);
});
