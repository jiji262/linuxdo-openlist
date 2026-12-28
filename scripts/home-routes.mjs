// 显式声明 br 才命中独立缓存。带权重或未声明的请求交给 CDN 协商，避免误发 br;q=0。
const brotli = {
  type: "header",
  key: "accept-encoding",
  value: "^(.*,)?[ \\t]*[Bb][Rr][ \\t]*(,.*)?$",
};

export const homeRoutes = [
  { src: "^/$", has: [brotli], dest: "/home-br" },
  { src: "^/$", dest: "/home" },
];
