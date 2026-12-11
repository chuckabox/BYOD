// Vite, plus the relay (/ws) and /api/status from server/relay.js, so `npm run dev` is the real thing.
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { attachRelay, status } from "./server/relay.js";

const relay: Plugin = {
  name: "relay",
  configureServer(server) {
    if (server.httpServer) attachRelay(server.httpServer);
    server.middlewares.use("/api/status", (_req, res) => res.setHeader("content-type", "application/json").end(JSON.stringify(status())));
  },
};

export default defineConfig({ plugins: [react(), relay], server: { host: true } });
