import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { inlineHome } from "./scripts/inline-home.mjs";

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: "openlist-home",
    apply: "build",
    generateBundle: {
      // 等 Vite 完成动态导入地址替换后再取入口代码。
      order: "post",
      handler(_, bundle) {
        const html = bundle["index.html"];
        if (html?.type !== "asset") throw Error("缺少首页 HTML");
        const source = inlineHome(String(html.source), bundle);
        this.emitFile({ type: "asset", fileName: "home.html", source });
      },
    },
  }],
  build: {
    modulePreload: false,
    rollupOptions: {
      output: {
        // 内嵌模块与首页同级。延迟页面从相同地址引用共享模块。
        entryFileNames: "[name]-[hash].js",
        manualChunks(id) {
          if (id.includes("/node_modules/") || id.includes("/src/utils/") ||
            /\/src\/components\/(Common|Selection)\.tsx$/.test(id)) return "shared";
        },
      },
    },
  },
});
