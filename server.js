// The whole app on one Node server: the built page from dist/, /api/status and the relay at /ws. For Render.
//   npm run build && npm start      (PORT defaults to 3000)
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { attachRelay, status } from "./server/relay.js";

const DIST = join(import.meta.dirname, "dist");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".json": "application/json", ".woff2": "font/woff2" };

const server = createServer(async (req, res) => {
  try {
    if (req.url === "/api/status") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(status()));
    const path = normalize(join(DIST, decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname)));
    if (!path.startsWith(DIST)) return res.writeHead(403).end();
    const file = await readFile(path).catch(() => null);
    if (file) return res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream", ...(path.includes(`${sep}assets${sep}`) && { "cache-control": "public, max-age=31536000, immutable" }) }).end(file);
    // The single-page app: its pages get the page, and any other address gets the same page with a 404, which shows
    // the app's "no such page" (the same routes as src/App.tsx).
    const page = /^\/(index\.html|play\/?|codelab\/?|j\/[A-Za-z]{4}(\/[A-Za-z]{6})?\/?)?$/.test(new URL(req.url ?? "/", "http://x").pathname);
    res.writeHead(page ? 200 : 404, { "content-type": "text/html" }).end(await readFile(join(DIST, "index.html")));
  } catch (e) {
    console.error(e);
    res.writeHead(500).end();
  }
});
attachRelay(server, undefined, { standin: true });
server.listen(Number(process.env.PORT) || 3000, () => console.log(`http://localhost:${process.env.PORT || 3000}`));

// Render sleeps a free web service after 15 minutes with no visitors, and a judge would wait about a minute. So on
// Render (which sets RENDER_EXTERNAL_URL) the server opens its own page every 10 minutes through its public address,
// which counts as a visitor, until AWAKE_UNTIL: the end of the event's results day (UTC, from the event's schedule).
// Set it at the first deploy. GitHub's scheduled workflows skip most runs, so they're no substitute.
const AWAKE_UNTIL = "2027-02-05T23:59:59Z"; // results day, winners about Friday 5 February 2027 (Brisbane)
const SELF = process.env.RENDER_EXTERNAL_URL;
if (SELF) setInterval(() => Date.now() < Date.parse(AWAKE_UNTIL) && fetch(SELF).catch(() => {}), 10 * 60 * 1000);
