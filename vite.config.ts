// Vite, plus the relay (/ws) and /api/status from server/relay.js, so `npm run dev` is the real thing.
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { attachRelay, status } from "./server/relay.js";

const relay: Plugin = {
  name: "relay",
  configureServer(server) {
    if (server.httpServer) attachRelay(server.httpServer, undefined, { standin: true });
    server.middlewares.use("/api/status", (_req, res) => res.setHeader("content-type", "application/json").end(JSON.stringify(status())));
  },
};

// The app's script blocks the first paint, so a page-to-page transition (the phone carrying over into the
// playground) lands on a page that already has its phone. Vite drops the attribute from index.html, so it goes back here.
const renderBlocking: Plugin = {
  name: "render-blocking",
  transformIndexHtml: { order: "post", handler: (html) => html.replace('<script type="module" crossorigin', '<script type="module" blocking="render" crossorigin') },
};

export default defineConfig({ plugins: [react(), relay, renderBlocking], server: { host: true } });
