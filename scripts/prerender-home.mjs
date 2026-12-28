import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "vite";
import { renderHome } from "../server/home.mjs";
import { currentHome } from "../server/regenerate-home.mjs";

const out = ".vercel/output";
const functions = `${out}/functions`;
const home = `${functions}/home.func`;
const expiration = 15 * 60;
const nodeVersion = process.versions.node.split(".")[0];
const json = (path, value) => writeFile(path, JSON.stringify(value));

async function buildRenderer(template) {
  const { regions } = JSON.parse(await readFile("vercel.json", "utf8"));
  await build({
    configFile: false,
    publicDir: false,
    ssr: { noExternal: true },
    build: {
      ssr: "server/regenerate-home.mjs",
      outDir: home,
      emptyOutDir: false,
      rollupOptions: { output: { entryFileNames: "index.mjs" } },
    },
  });
  await writeFile(`${home}/home.html`, template);
  await json(`${home}/.vc-config.json`, {
    runtime: `nodejs${nodeVersion}.x`, launcherType: "Nodejs", handler: "index.mjs", regions,
  });
}

async function firstRender(template) {
  if (process.env.VERCEL_ENV === "production" || process.env.DATABASE_URL || process.env.POSTGRES_URL) {
    return currentHome(template);
  }
  const archive = JSON.parse(await readFile("public/data/projects.json", "utf8"));
  return renderHome(template, archive);
}

async function prepare() {
  const template = await readFile("dist/home.html", "utf8");
  const page = await firstRender(template);
  await mkdir(functions, { recursive: true });
  await buildRenderer(template);
  await cp("dist", `${out}/static`, { recursive: true, filter: path => path !== "dist/home.html" });
  await writeFile(`${functions}/home.prerender-fallback.html`, page);
  await json(`${functions}/home.prerender-config.json`, {
    expiration, allowQuery: [], fallback: "home.prerender-fallback.html",
    initialHeaders: { "Content-Type": "text/html; charset=utf-8" },
  });
  // 只有首页走增量静态再生成。原有 API、定时任务和深链回退由 Vercel 合并。
  await json(`${out}/config.json`, {
    version: 3,
    routes: [{ src: "^/$", dest: "/home" }, { handle: "filesystem" }],
  });
}

prepare().catch(error => {
  console.error("生成首页失败", error.code || error.name);
  process.exitCode = 1;
});
