import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "vite";
import { pathToFileURL } from "node:url";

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
    define: { "process.env.NODE_ENV": '"production"' },
    esbuild: { jsx: "automatic" },
    build: {
      ssr: "server/home-entry.tsx",
      outDir: home,
      emptyOutDir: false,
      rollupOptions: { output: { entryFileNames: "index.mjs", inlineDynamicImports: true } },
    },
  });
  await writeFile(`${home}/home.html`, template);
  await json(`${home}/.vc-config.json`, {
    runtime: `nodejs${nodeVersion}.x`, launcherType: "Nodejs", handler: "index.mjs", regions,
  });
}

async function firstRender(template) {
  // 首次发布与后台刷新执行同一份服务端组件。
  const { firstPage } = await import(pathToFileURL(`${home}/index.mjs`).href);
  if (process.env.VERCEL_ENV === "production" || process.env.DATABASE_URL || process.env.POSTGRES_URL) {
    return firstPage(template);
  }
  const archive = JSON.parse(await readFile("public/data/projects.json", "utf8"));
  return firstPage(template, archive);
}

async function prepare() {
  const template = await readFile("dist/home.html", "utf8");
  await mkdir(functions, { recursive: true });
  await buildRenderer(template);
  const page = await firstRender(template);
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
