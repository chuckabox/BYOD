// Vite, plus /api/ai served by the same handler the hosts use, so `npm run dev` is the real thing.
// .env is loaded into process.env for that handler only; nothing from it reaches the browser bundle.
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { handle } from "./server/ai.js";
import { runWeb } from "./server/node.js";

const api: Plugin = {
  name: "api",
  configureServer(server) {
    server.middlewares.use("/api/ai", (req, res) => void runWeb(handle, req, res));
  },
};

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));
  return { plugins: [react(), api] };
});
