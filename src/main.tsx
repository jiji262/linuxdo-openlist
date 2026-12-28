import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { initialHome } from "./utils/home";

const initial = initialHome();
const root = document.getElementById("root")!;
const app = <StrictMode><App initial={initial} /></StrictMode>;
if (initial && root.hasChildNodes() && !location.search && !document.body.inert) {
  hydrateRoot(root, app);
} else {
  window.dispatchEvent(new Event("openlist:interactive"));
  root.replaceChildren();
  document.body.inert = false;
  createRoot(root).render(app);
}
