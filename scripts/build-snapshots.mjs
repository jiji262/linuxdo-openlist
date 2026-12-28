import { neon } from "@neondatabase/serverless";
import { initStore, refreshSnapshots } from "../server/snapshot-store.mjs";

async function main() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw Error("缺少 DATABASE_URL 或 POSTGRES_URL");
  const sql = neon(url);
  await initStore(sql);
  const snapshot = await refreshSnapshots(sql);
  console.log("已发布压缩快照", snapshot);
}

main().catch(error => {
  console.error("生成快照失败", error.code || error.message);
  process.exitCode = 1;
});
