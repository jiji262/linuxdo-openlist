import { createHash } from "node:crypto";
import { readArchive } from "./archive.mjs";
import { buildSnapshots } from "./snapshots.mjs";

function checksum(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

// 只有初始化脚本建表。四个版本同一行切换，读取时只取一个压缩包。
export async function initStore(sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS public.project_snapshots (
      id smallint PRIMARY KEY CHECK (id = 1),
      revision timestamptz NOT NULL,
      checksums jsonb NOT NULL,
      initial_br bytea NOT NULL,
      initial_gzip bytea NOT NULL,
      full_br bytea NOT NULL,
      full_gzip bytea NOT NULL
    )
  `;
}

export async function saveSnapshots(sql, version, { initial, full }) {
  const checksums = {
    initial_br: checksum(initial.br), initial_gzip: checksum(initial.gzip),
    full_br: checksum(full.br), full_gzip: checksum(full.gzip),
  };
  const published = await sql`
    INSERT INTO public.project_snapshots AS current
      (id, revision, checksums, initial_br, initial_gzip, full_br, full_gzip)
    SELECT 1, updated_at, ${JSON.stringify(checksums)}::jsonb,
      decode(${initial.br.toString("base64")}, 'base64'),
      decode(${initial.gzip.toString("base64")}, 'base64'),
      decode(${full.br.toString("base64")}, 'base64'),
      decode(${full.gzip.toString("base64")}, 'base64')
    FROM site_stats WHERE id = 1 AND updated_at = ${version}::timestamptz
    ON CONFLICT (id) DO UPDATE SET
      revision = EXCLUDED.revision, checksums = EXCLUDED.checksums,
      initial_br = EXCLUDED.initial_br, initial_gzip = EXCLUDED.initial_gzip,
      full_br = EXCLUDED.full_br, full_gzip = EXCLUDED.full_gzip
    WHERE current.revision <= EXCLUDED.revision
    RETURNING revision
  `;
  if (!published.length) throw Error("归档已更新，放弃发布旧快照");
}

export async function loadSnapshot(sql, { initial, encoding }) {
  const br = encoding === "br";
  const [row] = await sql`
    SELECT a.revision AS "updatedAt", a.checksums, encode(
      CASE WHEN ${initial}::boolean THEN
        CASE WHEN ${br}::boolean THEN a.initial_br ELSE a.initial_gzip END
      ELSE
        CASE WHEN ${br}::boolean THEN a.full_br ELSE a.full_gzip END
      END, 'base64') AS payload
    FROM public.project_snapshots a
    JOIN site_stats s ON s.id = a.id AND s.updated_at = a.revision
    WHERE a.id = 1
  `;
  if (!row?.payload) return null;
  const body = Buffer.from(row.payload, "base64");
  const key = `${initial ? "initial" : "full"}_${br ? "br" : "gzip"}`;
  if (checksum(body) !== row.checksums?.[key]) throw Error("快照校验失败");
  return { updatedAt: row.updatedAt, body };
}

export async function refreshSnapshots(sql) {
  const { version, dataset } = await readArchive(sql);
  const pair = await buildSnapshots(dataset);
  await saveSnapshots(sql, version, pair);
  return {
    updatedAt: dataset.updatedAt,
    projects: dataset.items.length,
    brBytes: pair.full.br.length,
    gzipBytes: pair.full.gzip.length,
  };
}
