import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";

const html = `<html><head>
  <script type="module" crossorigin src="/index-1.js"></script>
  <link rel="stylesheet" crossorigin href="/assets/test.css">
</head><body><div id="root"></div></body></html>`;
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
  assert.ok(page.indexOf('id="root"') < page.indexOf('type="importmap"'));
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

async function earlyPage(search = "", hash = "") {
  const { inlineHome } = await import("../scripts/inline-home.mjs");
  const page = inlineHome(html, bundle);
  const source = page.match(/<body><script>([\s\S]+?)<\/script>/)[1];
  const document = Object.assign(new EventTarget(), { body: { hidden: false } });
  const window = new EventTarget();
  runInNewContext(source, { document, window, location: { search, hash }, Event });
  return { document, window };
}

test("接管前保留最新搜索词和推荐按钮，表单可直接提交，接管后解除拦截", async () => {
  const { document, window } = await earlyPage();
  const calls = [];
  const field = { id: "project-search" };
  const button = { type: "submit", form: null, matches: () => false, click: () => calls.push("推荐词") };
  function send(type, target) {
    const event = new Event(type, { cancelable: true });
    Object.defineProperty(event, "target", { value: target });
    return document.dispatchEvent(event);
  }
  send("input", { ...field, value: "截" });
  send("input", { ...field, value: "截图" });
  const join = { ...button, matches: selector => selector === ".card .join", click: () => calls.push("加入对比") };
  assert.equal(send("click", { closest: () => join }), false);
  assert.equal(send("click", { closest: () => button }), false);
  assert.equal(send("click", { closest: () => ({ ...button, form: {} }) }), true);
  const compare = { ...button, matches: selector => selector === ".compare-entry" };
  assert.equal(send("click", { closest: () => compare }), false);
  document.querySelector = () => ({ click: () => calls.push("进入对比") });
  const detail = actions => actions.forEach(a => typeof a === "string" ? calls.push(a) : a());
  window.dispatchEvent(new CustomEvent("openlist:interactive", { detail }));
  assert.deepEqual(calls, ["加入对比", "截图", "推荐词", "进入对比"]);
  assert.equal(send("click", { closest: () => button }), true);
});

test("直达链接不隐藏整个文档，不允许操作尚未按地址筛选的首屏", async () => {
  for (const location of [["?q=RSS"], ["", "#featured"], ["", "#insights"]]) {
    const { document } = await earlyPage(...location);
    assert.ok(!document.body.hidden);
    assert.equal(document.body.inert, true);
  }
  assert.ok(!(await earlyPage()).document.body.inert);
});

test("首页只给明确支持 br 的请求返回预压缩版本，其他入口和编码保持兼容", async () => {
  const { homeRoutes } = await import("../scripts/home-routes.mjs");
  const [compressed, fallback] = homeRoutes;
  assert.equal(compressed.src, "^/$");
  assert.equal(compressed.dest, "/home-br");
  assert.deepEqual(fallback, { src: "^/$", dest: "/home" });
  const [condition] = compressed.has;
  assert.equal(condition.type, "header");
  assert.equal(condition.key, "accept-encoding");
  const pattern = new RegExp(condition.value);
  for (const value of ["gzip, deflate, br, zstd", "br", "gzip, br", "BR, gzip"]) assert.match(value, pattern);
  for (const value of ["", "gzip", "identity", "bravo", "br;q=0", "gzip, br;q=0.0, deflate"]) {
    assert.doesNotMatch(value, pattern);
  }
});
