// Runs a web-standard (Request) => Response handler on Node's own http server, for `npm run dev` (vite.config.ts)
// and server.js. Vercel and Netlify call the handler directly, so they don't need this.
import { Readable } from "node:stream";

export async function runWeb(handler, req, res) {
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const request = new Request(`http://${req.headers.host ?? "localhost"}${req.url}`, {
    method: req.method,
    headers: { "x-forwarded-for": req.socket.remoteAddress ?? "", ...req.headers },
    body: hasBody ? Readable.toWeb(req) : undefined,
    duplex: "half",
  });
  const response = await handler(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}
