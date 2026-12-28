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

export function inlineHome(html, bundle) {
  const script = /<script type="module"[^>]* src="\/([^"]+)"[^>]*><\/script>/;
  const css = /<link rel="stylesheet"[^>]* href="\/([^"]+)"[^>]*>/g;
  if (!script.test(html)) throw Error("缺少首页脚本入口");
  const page = html.replace(script, (_, key) => inlineScript(key, bundle));
  return page.replace(css, (_, key) => {
    const style = bundle[key]?.source;
    if (typeof style !== "string" || /<\/style/i.test(style)) throw Error("首页样式格式不符");
    return `<style>${style}</style>`;
  });
}
