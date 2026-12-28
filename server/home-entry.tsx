import { renderToString } from "react-dom/server";
import { App } from "../src/App";
import type { ProjectsDataset } from "../src/types";
import type { IncomingMessage, ServerResponse } from "node:http";
import { renderHome } from "./home.mjs";
import { currentHome, serveHome } from "./regenerate-home.mjs";

function view(seed: ProjectsDataset) {
  return renderToString(<App initial={seed} />);
}

export function firstPage(template: string, archive?: ProjectsDataset) {
  return archive ? renderHome(template, archive, view) : currentHome(template, view);
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return serveHome(req, res, view);
}
