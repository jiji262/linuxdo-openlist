import { renderToString } from "react-dom/server";
import { App } from "../src/App";
import type { ProjectsDataset } from "../src/types";
import type { IncomingMessage, ServerResponse } from "node:http";
import { renderCompressedHome, renderHome } from "./home.mjs";
import { currentHome, serveHome } from "./regenerate-home.mjs";

function view(seed: ProjectsDataset) {
  return renderToString(<App initial={seed} />);
}

const headers = { "Content-Type": "text/html; charset=utf-8", Vary: "Accept-Encoding" };
const standard = {
  headers,
  render: (html: string, data: ProjectsDataset) => renderHome(html, data, view),
};
const compressed = {
  headers: { ...headers, "Content-Encoding": "br" },
  render: (html: string, data: ProjectsDataset) => renderCompressedHome(html, data, view),
};

async function firstPages(html: string, data: ProjectsDataset) {
  return {
    home: { headers: standard.headers, body: standard.render(html, data) },
    "home-br": { headers: compressed.headers, body: await compressed.render(html, data) },
  };
}

export function initialPages(template: string, archive?: ProjectsDataset) {
  return archive ? firstPages(template, archive) : currentHome(template, firstPages);
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return serveHome(req, res, standard);
}

export function brotliHandler(req: IncomingMessage, res: ServerResponse) {
  return serveHome(req, res, compressed);
}
