import assert from "node:assert/strict";
import test from "node:test";

const html = `<html><head>
  <script type="module" crossorigin src="/index-1.js"></script>
  <link rel="stylesheet" crossorigin href="/assets/test.css">
</head><body></body></html>`;
const shared = 'export const name="中文 $& <script> </script> % # ?";';
const entry = 'import { name } from "./assets/shared-1.js"; console.log(name);';
const css = '.header{color:red}';
const bundle = {
  "index-1.js": { type: "chunk", isEntry: true, code: entry, imports: ["assets/shared-1.js"] },
  "assets/shared-1.js": { type: "chunk", code: shared, imports: [], dynamicImports: [] },
  "assets/detail.js": { type: "chunk", code: 'console.log("detail")', imports: ["assets/shared-1.js"] },
  "assets/test.css": { type: "asset", source: css },
};

test("构建首页时直接交付入口、样式和共享模块，按需页面复用同一份共享模块", async () => {
  const { inlineHome } = await import("../scripts/inline-home.mjs");
  const page = inlineHome(html, bundle);
  assert.equal(page.includes('src="/index-1.js"'), false);
  assert.equal(page.includes('rel="stylesheet"'), false);
  assert.ok(page.includes(entry));
  assert.ok(page.includes(css));
  assert.equal(page.includes('console.log("detail")'), false);
  const map = JSON.parse(page.match(/<script type="importmap">([^<]+)<\/script>/)[1]);
  assert.equal(await (await fetch(map.imports["/assets/shared-1.js"])).text(), shared);
  assert.ok(page.indexOf("importmap") < page.indexOf('type="module"'));
});

test("共享代码含有相对依赖或入口丢失时停止打包，避免发布白屏", async () => {
  const { inlineHome } = await import("../scripts/inline-home.mjs");
  const dependency = { ...bundle["assets/shared-1.js"], imports: ["other.js"] };
  assert.throws(() => inlineHome(html, { ...bundle, "assets/shared-1.js": dependency }), /依赖/);
  assert.throws(() => inlineHome("<html></html>", bundle), /入口/);
  const incomplete = { ...bundle["index-1.js"], code: "load(__VITE_PRELOAD__)" };
  assert.throws(() => inlineHome(html, { ...bundle, "index-1.js": incomplete }), /入口/);
});
