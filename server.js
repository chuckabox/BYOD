// The whole app on one Node server: the built page from dist/ plus /api/ai. For Render (or any host that runs
// `node server.js`); Vercel and Netlify don't use it.
//   npm run build && npm start      (PORT defaults to 3000)
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { handle } from "./server/ai.js";
import { runWeb } from "./server/node.js";

const DIST = join(import.meta.dirname, "dist");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".json": "application/json", ".woff2": "font/woff2" };

createServer(async (req, res) => {
  try {
    if (req.url?.startsWith("/api/ai")) return await runWeb(handle, req, res);
    const path = normalize(join(DIST, decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname)));
    if (!path.startsWith(DIST)) return res.writeHead(403).end();
    const file = await readFile(path).catch(() => null);
    if (file) return res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(file);
    res.writeHead(200, { "content-type": "text/html" }).end(await readFile(join(DIST, "index.html"))); // single-page app
  } catch (e) {
    console.error(e);
    res.writeHead(500).end();
  }
}).listen(Number(process.env.PORT) || 3000, () => console.log(`http://localhost:${process.env.PORT || 3000}`));
