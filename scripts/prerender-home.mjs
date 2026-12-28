import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "vite";
import { pathToFileURL } from "node:url";
import { homeRoutes } from "./home-routes.mjs";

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
  const config = { runtime: `nodejs${nodeVersion}.x`, launcherType: "Nodejs", regions };
  for (const [name, entry] of [["home-br", "brotliHandler"], ["openlist-details", "detailsHandler"]]) {
    const folder = `${functions}/${name}.func`;
    await cp(home, folder, { recursive: true });
    await writeFile(`${folder}/handler.mjs`, `export { ${entry} as default } from "./index.mjs";\n`);
    await json(`${folder}/.vc-config.json`, { ...config, handler: "handler.mjs" });
  }
  await json(`${home}/.vc-config.json`, { ...config, handler: "index.mjs" });
}

async function firstRender(template) {
  // 首次发布与后台刷新执行同一份服务端组件。
  const { initialPages } = await import(pathToFileURL(`${home}/index.mjs`).href);
  if (process.env.VERCEL_ENV === "production" || process.env.DATABASE_URL || process.env.POSTGRES_URL) {
    return initialPages(template);
  }
  const archive = JSON.parse(await readFile("public/data/projects.json", "utf8"));
  return initialPages(template, archive);
}

async function prerender(name, { headers, body }) {
  const suffix = headers["Content-Type"].startsWith("application/json") ? "json" : "html";
  const fallback = `${name}.prerender-fallback.${suffix}`;
  await writeFile(`${functions}/${fallback}`, body);
  await json(`${functions}/${name}.prerender-config.json`, {
    expiration, allowQuery: [], fallback, initialHeaders: headers,
  });
}

async function prepare() {
  const template = await readFile("dist/home.html", "utf8");
  await mkdir(functions, { recursive: true });
  await buildRenderer(template);
  const pages = await firstRender(template);
  await cp("dist", `${out}/static`, { recursive: true, filter: path => path !== "dist/home.html" });
  for (const [name, page] of Object.entries(pages)) await prerender(name, page);
  // 首页和详情包走增量静态再生成。原有 API、定时任务和深链回退由 Vercel 合并。
  await json(`${out}/config.json`, {
    version: 3,
    routes: [...homeRoutes, { handle: "filesystem" }],
  });
}

prepare().catch(error => {
  console.error("生成首页失败", error.code || error.name);
  process.exitCode = 1;
});
