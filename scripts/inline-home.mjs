// 入口和延迟页面使用同一个模块地址，避免切换页面时创建第二个 React 实例。
function sharedModules(entry, bundle) {
  const imports = {};
  for (const key of entry.imports) {
    const dependency = bundle[key];
    if (dependency?.type !== "chunk" || dependency.imports.length || dependency.dynamicImports.length) {
      throw Error("首页共享模块必须是独立依赖");
    }
    imports["/" + key] = "data:text/javascript;charset=utf-8," + encodeURIComponent(dependency.code);
  }
  return `<script type="importmap">${JSON.stringify({ imports })}</script>`;
}

function inlineScript(key, bundle) {
  const entry = bundle[key];
  if (!entry?.isEntry || key.includes("/") || /<\/script|<!--|__VITE_PRELOAD__/i.test(entry.code)) {
    throw Error("首页脚本入口格式不符");
  }
  return sharedModules(entry, bundle) + `<script type="module">${entry.code}</script>`;
}

// 服务端已生成卡片，React 尚未接管。链接和搜索表单可正常跳转，其余操作依次保留。
function earlyControls() {
  if (location.search || location.hash === "#featured" || location.hash === "#insights") {
    // 隐藏整个文档会让 WebKit 延迟执行异步模块，直达页只暂时禁用交互。
    document.body.inert = true;
    return;
  }
  const selections = [], actions = [];
  function input(event) {
    if (event.target.id !== "project-search") return;
    if (typeof actions.at(-1) === "string") actions.pop();
    actions.push(event.target.value);
  }
  function click(event) {
    const button = event.target.closest("button");
    if (!button || (button.form && button.type === "submit")) return;
    event.preventDefault();
    event.stopPropagation();
    // 先保存用户眼前的卡片选择，搜索可能会移除原卡片。
    if (button.matches(".card .join")) selections.push(() => button.click());
    else if (button.matches(".compare-entry")) actions.push(() => document.querySelector(".masthead .compare-entry")?.click());
    else actions.push(() => button.click());
  }
  function change(event) {
    const field = event.target;
    if (field.tagName !== "SELECT") return;
    const value = field.value;
    event.stopPropagation();
    actions.push(() => {
      field.value = value;
      field.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  document.addEventListener("input", input, true);
  document.addEventListener("click", click, true);
  document.addEventListener("change", change, true);
  window.addEventListener("openlist:interactive", event => {
    document.removeEventListener("input", input, true);
    document.removeEventListener("click", click, true);
    document.removeEventListener("change", change, true);
    event.detail?.([...selections, ...actions]);
  }, { once: true });
}

export function inlineHome(html, bundle) {
  const script = /<script type="module"[^>]* src="\/([^"]+)"[^>]*><\/script>/;
  const css = /<link rel="stylesheet"[^>]* href="\/([^"]+)"[^>]*>/g;
  const key = html.match(script)?.[1];
  if (!key || !html.includes("</body>")) throw Error("缺少首页脚本入口");
  // 先传输样式和可操作的检索页，再传输体积较大的模块。
  const page = html.replace(script, "")
    .replace("<body>", () => `<body><script>(${earlyControls.toString()})()</script>`)
    .replace("</body>", () => inlineScript(key, bundle) + "</body>");
  return page.replace(css, (_, key) => {
    const style = bundle[key]?.source;
    if (typeof style !== "string" || /<\/style/i.test(style)) throw Error("首页样式格式不符");
    return `<style>${style}</style>`;
  });
}
