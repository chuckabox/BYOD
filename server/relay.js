// The relay: pairs one QNX board with its phones by a 4-letter code and passes messages between them.
// Contracts: PLAN.md, "The contracts". A phone only ever reaches the board whose code it joined (CLAUDE.md rule 1).
//   wss://<site>/ws?role=board[&public=1] -> { t: "code", code, url }   (public: the site shows its QR)
//   wss://<site>/ws?role=phone&code=ABCD  -> { t: "status", board, phone }
import { randomInt } from "node:crypto";
import { WebSocketServer } from "ws";

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O: they read as 1 and 0
const CAPS = new Set(["motion", "buttons", "screen", "buzz", "torch", "sound"]);
const FROM_PHONE = new Set(["motion", "button"]);
const TO_PHONE = new Set(["buzz", "torch", "screen", "sound"]);
const boards = new Map(); // code -> { ws, phones: Map<id, ws>, next }

const send = (ws, msg) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg));
const parse = (data) => { try { const m = JSON.parse(data); return m && typeof m.t === "string" ? m : null; } catch { return null; } };

function newCode() {
  for (;;) {
    const code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
    if (!boards.has(code)) return code;
  }
}

function origin(req) {
  const proto = req.headers["x-forwarded-proto"] ?? (req.socket.encrypted ? "https" : "http");
  return `${proto}://${req.headers.host}`;
}

function onBoard(ws, req, open) {
  const code = newCode();
  const board = { ws, phones: new Map(), next: 1, open, url: `${origin(req)}/j/${code}` };
  boards.set(code, board);
  send(ws, { t: "code", code, url: board.url });
  ws.on("message", (data) => {
    const m = parse(data);
    if (!m || !TO_PHONE.has(m.t)) return;
    const phone = board.phones.get(String(m.phone));
    if (phone) send(phone, m);
  });
  ws.on("close", () => {
    boards.delete(code);
    for (const phone of board.phones.values()) { send(phone, { t: "status", board: "gone" }); phone.close(4000, "board gone"); }
  });
}

function onPhone(ws, code) {
  const board = boards.get(code);
  if (!board) { send(ws, { t: "status", board: "gone" }); return ws.close(4404, "no board with that code"); }
  let id = null;
  ws.on("message", (data) => {
    const m = parse(data);
    if (!m) return;
    if (id === null) {
      if (m.t !== "hello") return;
      id = String(board.next++);
      board.phones.set(id, ws);
      const caps = Array.isArray(m.caps) ? m.caps.filter((c) => CAPS.has(c)) : [];
      const kind = ["android", "iphone"].includes(m.kind) ? m.kind : "other";
      send(board.ws, { t: "joined", phone: id, caps, kind });
      return send(ws, { t: "status", board: "live", phone: id });
    }
    if (FROM_PHONE.has(m.t)) send(board.ws, { ...m, phone: id });
  });
  ws.on("close", () => {
    if (id === null || board.phones.get(id) !== ws) return;
    board.phones.delete(id);
    send(board.ws, { t: "left", phone: id, reason: ws.timedOut ? "timeout" : "closed" });
  });
}

// Attaches the relay to an http server (server.js, and Vite's dev server).
export function attachRelay(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname !== "/ws") return; // Vite's own hot-reload socket shares the dev server
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.isAlive = true;
      ws.on("pong", () => { ws.isAlive = true; });
      ws.on("error", console.error);
      const role = url.searchParams.get("role");
      if (role === "board") onBoard(ws, req, url.searchParams.get("public") === "1");
      else if (role === "phone") onPhone(ws, (url.searchParams.get("code") ?? "").toUpperCase());
      else ws.close(4400, "role must be board or phone");
    });
  });
  // A phone that sleeps mid-connection never says goodbye; the ping finds it. QNX's own dropout timer is faster.
  setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.timedOut = true; ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, 5000).unref();
}

// GET /api/status: is the demo board (a QNX started with byodd -p) connected right now, and its join link, so the
// site can show its QR (CLAUDE.md rule 4). Private boards never show here.
// ponytail: anyone can connect a board with public=1; add a shared secret if a stranger ever does.
export function status() {
  const demo = [...boards.entries()].find(([, b]) => b.open);
  if (!demo) return { live: false, phones: 0 };
  const [code, b] = demo;
  return { live: true, phones: b.phones.size, join: { code, url: b.url } };
}
