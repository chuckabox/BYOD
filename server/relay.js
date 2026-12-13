// The relay: pairs one QNX board with its phones by a 4-letter code and passes messages between them.
// Contracts: src/protocol.ts. A phone only ever reaches the board whose code it joined: never another pair's.
//   wss://<site>/ws?role=board[&public=1][&want=ABCD&key=K] -> { t: "code", code, url, key }   (public: the site shows its QR)
// A restarted board asks for its old code back with the key it was given, so its phones and QR still work. The relay
// keeps a code for its key for 10 minutes after the board leaves. After the relay itself restarts it knows no keys,
// and the first board to ask gets the code.
// ponytail: that first ask is open to a stranger who saw the code; byodd asks again within seconds of a redeploy.
//   wss://<site>/ws?role=phone&code=ABCD  -> { t: "status", board, phone }
//   wss://<site>/ws?role=watch[&tag=T]    -> { t: "watch", code, url }   (the playground, on the demo board only)
// A watcher gets a private tag in its join link. It sees only phones that joined with that tag: what they send QNX
// and what QNX sends them. It can ask QNX for a few writes on them; QNX does the writing (byodd's "ask"). It can also disconnect one ("drop").
// A tag outlives its page by a minute, so the landing page can hand its phone to /play (&tag=T takes it over). A
// free tag can be claimed too, so a playground back after a restart keeps its QR, and its phones find it again.
const KEEP_TAG_MS = 60_000;
import { randomBytes, randomInt } from "node:crypto";
import { WebSocketServer } from "ws";
import { runStandin } from "./standin.js";

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O: they read as 1 and 0
const CAPS = new Set(["motion", "buttons", "screen", "buzz", "torch", "sound"]);
const FROM_PHONE = new Set(["motion", "button", "beat"]); // beat: a phone with no motion, still there
const MOTION_KEYS = ["seq", "ms", "ax", "ay", "az", "alpha", "beta", "gamma"];
// A phone's message, rebuilt from its known fields only, so nothing a page adds (a nested "phone", a huge field) reaches QNX.
function fromPhone(m, phone) {
  if (!FROM_PHONE.has(m.t)) return null;
  if (m.t === "beat") return { t: "beat", phone };
  if (m.t === "button") return "ABCD".includes(m.id) && m.id.length === 1 && typeof m.down === "boolean" ? { t: "button", id: m.id, down: m.down, phone } : null;
  const out = { t: "motion", phone };
  for (const k of MOTION_KEYS) if (Number.isFinite(m[k])) out[k] = m[k];
  return out;
}
const TO_PHONE = new Set(["buzz", "torch", "screen", "sound"]);
// The codelab's programs byodd can run for a phone (PROGS in qnx/byodd.c); asking for the running one stops it.
const PROGS = ["blink", "button", "answer", "buzzer", "keys", "theremin"];
const ASKS = new Set(["buzz", "hello", "torch", "beep", "say", ...PROGS]);
// Typed words for a phone's screen: printable text only (no quotes or backslashes, which byodd's JSON reader doesn't
// take), cut into the screen's 8 lines of 32, joined with \n for byodd to split.
const screenText = (t) => String(t).replace(/[^\x20-\x7e]/g, " ").replace(/["\\]/g, "'").trim().match(/.{1,32}/g)?.slice(0, 8).join("\n") ?? "";
const BEAT_GONE_MS = 20_000;
const KEEP_CODE_MS = 10 * 60_000;
const boards = new Map(); // code -> { ws, phones: Map<id, ws>, watchers: Map<tag, ws> }
const keys = new Map(); // code -> the key of the board that holds it, kept a while after it leaves
// The stand-in (server/standin.js): our own board for the playground while no real QNX is connected. Only this server
// can open it (the secret), and it never holds a code's key, so a real QNX asking for its code back always gets it.
const STANDIN_SECRET = randomBytes(12).toString("hex");
const standinBoard = () => [...boards.entries()].find(([, b]) => b.standin);

const send = (ws, msg) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg));
const parse = (data) => { try { const m = JSON.parse(data); return m && typeof m.t === "string" ? m : null; } catch { return null; } };

const letters = (n) => Array.from({ length: n }, () => LETTERS[randomInt(LETTERS.length)]).join("");

function newCode() {
  for (;;) {
    const code = letters(4);
    if (!boards.has(code) && !keys.has(code)) return code;
  }
}

// A copy for the playground that a phone joined through, if any.
function watch(board, phone, msg) {
  const w = phone.tag && board.watchers.get(phone.tag);
  if (w) send(w, msg);
}

function origin(req) {
  const proto = req.headers["x-forwarded-proto"] ?? (req.socket.encrypted ? "https" : "http");
  return `${proto}://${req.headers.host}`;
}

const isCode = (s) => s.length === 4 && [...s].every((c) => LETTERS.includes(c));

function onBoard(ws, req, open, want, key, standin) {
  const again = isCode(want) && /^[0-9a-f]{16}$/.test(key) && (keys.get(want) ?? key) === key;
  const stand = open && !standin && standinBoard(); // a real QNX joining takes the stand-in's code, so its phones and QR carry on
  const code = stand && !(again && want === stand[0]) ? stand[0] : standin ? (isCode(want) && !boards.has(want) ? want : newCode()) : again ? want : newCode();
  if (stand) stand[1].ws.terminate(); // the stand-in steps aside: its phones hear "gone" and join this QNX by themselves
  boards.get(code)?.ws.terminate(); // the same board, back before its old link timed out: the new one wins
  // The stand-in connects from inside this server, so its join link takes the site's public address instead (Render
  // sets RENDER_EXTERNAL_URL; a playground that connects later sets it from its own address, see onWatch).
  const board = { ws, phones: new Map(), watchers: new Map(), open, standin, url: `${standin ? process.env.RENDER_EXTERNAL_URL ?? origin(req) : origin(req)}/j/${code}` };
  boards.set(code, board);
  if (!standin) keys.set(code, again && code === want ? key : randomBytes(8).toString("hex"));
  send(ws, { t: "code", code, url: board.url, key: standin ? "" : keys.get(code) });
  ws.on("message", (data) => {
    const m = parse(data);
    if (m?.t === "beat") { board.beat = Date.now(); return send(ws, { t: "beat" }); } // byodd's link check
    if (m?.t === "running") { // which program byodd runs for a phone: for its playground only
      const phone = board.phones.get(String(m.phone));
      return phone && watch(board, phone, { t: "running", phone: String(m.phone), prog: String(m.prog ?? "") });
    }
    if (!m || !TO_PHONE.has(m.t)) return;
    const phone = board.phones.get(String(m.phone));
    if (!phone) return;
    send(phone, m);
    watch(board, phone, m);
    if (m.t === "screen") phone.lastScreen = m; // for a playground that takes over later
    if (m.t === "torch") phone.lastTorch = m;
  });
  ws.on("close", () => {
    if (boards.get(code) === board) {
      boards.delete(code);
      setTimeout(() => !boards.has(code) && keys.delete(code), KEEP_CODE_MS).unref();
    }
    for (const phone of board.phones.values()) { send(phone, { t: "status", board: "gone" }); phone.close(4000, "board gone"); }
    for (const w of board.watchers.values()) if (w) { send(w, { t: "status", board: "gone" }); w.close(4000, "board gone"); }
  });
}

const MAX_PHONES = 32; // byodd serves phones 1 to 32 (MAX_PHONES in qnx/byodd.c)

function onPhone(ws, code) {
  const board = boards.get(code);
  if (!board) { send(ws, { t: "status", board: "gone" }); return ws.close(4404, "no board with that code"); }
  let id = null;
  ws.heard = Date.now();
  ws.on("message", (data) => {
    const m = parse(data);
    if (!m) return;
    ws.heard = Date.now(); // the page sends motion or a beat at least twice a second while it's open
    if (id === null) {
      if (m.t !== "hello") return;
      let n = 1;
      while (board.phones.has(String(n))) n++; // the lowest free number, so a busy demo board never runs out
      const again = Number(m.again); // back from a lock: its old number, if nobody took it meanwhile
      id = Number.isInteger(again) && again >= 1 && again <= MAX_PHONES && !board.phones.has(String(again)) ? String(again) : String(n);
      if (Number(id) > MAX_PHONES) { id = null; return ws.close(4429, "this board has all the phones it takes"); }
      board.phones.set(id, ws);
      if (typeof m.watch === "string" && isTag(m.watch.toUpperCase())) ws.tag = m.watch.toUpperCase(); // its playground may not be back yet
      const caps = Array.isArray(m.caps) ? m.caps.filter((c) => CAPS.has(c)) : [];
      const kind = ["android", "iphone"].includes(m.kind) ? m.kind : "other";
      ws.joined = { t: "joined", phone: id, caps, kind };
      send(board.ws, ws.joined);
      watch(board, ws, ws.joined);
      return send(ws, { t: "status", board: "live", phone: id, ...(board.standin && { standin: true }) });
    }
    const out = fromPhone(m, id);
    if (!out) return;
    send(board.ws, out);
    watch(board, ws, out);
    if (out.t === "button") { ws.held ??= new Set(); out.down ? ws.held.add(out.id) : ws.held.delete(out.id); } // for a takeover
  });
  ws.on("close", () => {
    if (id === null || board.phones.get(id) !== ws) return;
    board.phones.delete(id);
    send(board.ws, { t: "left", phone: id, reason: ws.timedOut ? "timeout" : "closed" });
    watch(board, ws, { t: "left", phone: id });
  });
}

const isTag = (s) => s.length === 6 && [...s].every((c) => LETTERS.includes(c));

function onWatch(ws, want, req) {
  const demo = [...boards.entries()].find(([, b]) => b.open);
  if (!demo) { send(ws, { t: "status", board: "gone" }); return ws.close(4404, "the demo board is off"); }
  const [code, board] = demo;
  if (board.standin && !process.env.RENDER_EXTERNAL_URL) board.url = `${origin(req)}/j/${code}`; // locally: the address this page came from
  let tag = isTag(want) ? want : undefined;
  const before = tag && board.watchers.get(tag);
  if (!tag) do tag = letters(6); while (board.watchers.has(tag));
  board.watchers.set(tag, ws);
  before?.close(4001, "another page took this tag"); // the newest page wins
  send(ws, { t: "watch", code, url: `${board.url}/${tag}`, ...(board.standin && { standin: true }) });
  for (const phone of board.phones.values()) if (phone.tag === tag) {
    send(ws, phone.joined);
    if (phone.lastScreen) send(ws, phone.lastScreen);
    if (phone.lastTorch) send(ws, phone.lastTorch);
    for (const b of phone.held ?? []) send(ws, { t: "button", id: b, down: true, phone: phone.joined.phone });
  }
  let last = 0;
  ws.on("message", (data) => {
    const m = parse(data);
    const phone = m && board.phones.get(String(m.phone)); // one of the phones that joined through this page, never another
    if (phone?.tag !== tag) return;
    if (m.t === "drop") return phone.close(4002, "disconnected from the playground"); // QNX hears it left, as if it closed its page
    if (m.t !== "ask" || !ASKS.has(m.what) || Date.now() - last < 250) return; // 250 ms: no flood of buzzes
    last = Date.now();
    if (m.what === "say") {
      const text = screenText(m.text ?? "");
      if (text) send(board.ws, { t: "ask", phone: String(m.phone), what: "say", text });
      return;
    }
    send(board.ws, { t: "ask", phone: String(m.phone), what: m.what });
  });
  ws.on("close", () => {
    if (board.watchers.get(tag) !== ws) return;
    board.watchers.set(tag, null);
    setTimeout(() => board.watchers.get(tag) === null && board.watchers.delete(tag), KEEP_TAG_MS).unref();
  });
}

// Attaches the relay to an http server (server.js, and Vite's dev server).
// goneMs: how long a board or phone can go quiet before it's dropped (a test passes a shorter one).
// standin: run the stand-in board while no real QNX is connected (server.js and the dev server; the tests don't).
export function attachRelay(server, goneMs = BEAT_GONE_MS, { standin = false } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname !== "/ws") return; // Vite's own hot-reload socket shares the dev server
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.isAlive = true;
      ws.on("pong", () => { ws.isAlive = true; });
      ws.on("error", console.error);
      const role = url.searchParams.get("role");
      if (role === "board") onBoard(ws, req, url.searchParams.get("public") === "1", (url.searchParams.get("want") ?? "").toUpperCase(), url.searchParams.get("key") ?? "", url.searchParams.get("standin") === STANDIN_SECRET);
      else if (role === "phone") onPhone(ws, (url.searchParams.get("code") ?? "").toUpperCase());
      else if (role === "watch") onWatch(ws, (url.searchParams.get("tag") ?? "").toUpperCase(), req);
      else ws.close(4400, "role must be board, phone or watch");
    });
  });
  // A phone that sleeps mid-connection never says goodbye; the ping finds it. QNX's own dropout timer is faster.
  // A board that sends heartbeats (byodd does, every 5 s) and then stops is gone, even if its socket looks open:
  // Render's proxy answers our pings itself, so they can't tell. Dropping it turns the site's "live" off.
  // A phone page left open in a background tab (every scan opens a new one) goes quiet the same way, and is dropped
  // so its number is free again. A phone back from a lock rejoins and asks for its old number.
  setInterval(() => {
    const now = Date.now();
    for (const b of boards.values()) {
      if (b.beat && now - b.beat > goneMs) b.ws.terminate();
      for (const p of b.phones.values()) if (now - p.heard > goneMs) { p.timedOut = true; p.terminate(); }
    }
  }, Math.min(5000, goneMs / 4)).unref();
  if (standin) superviseStandin(server);
  setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.timedOut = true; ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, 5000).unref();
}

// Starts the stand-in once no real QNX board is connected: 10 s after this server starts, and 2 s after a real one
// leaves. It asks for the last real QNX's code, so phones and QR codes from before keep working, and a real QNX coming
// back (a byodd restart takes seconds) takes the code straight back.
const STANDIN_AFTER_START_MS = 10_000;
const STANDIN_AFTER_LEAVE_MS = 2_000;
function superviseStandin(server) {
  let realSeen = Date.now(), realCode = "", grace = STANDIN_AFTER_START_MS, client = null;
  setInterval(() => {
    const real = [...boards.entries()].find(([, b]) => b.open && !b.standin);
    if (real) { realSeen = Date.now(); realCode = real[0]; grace = STANDIN_AFTER_LEAVE_MS; return; }
    if (standinBoard() || (client && client.readyState <= 1) || Date.now() - realSeen < grace) return;
    const port = server.address()?.port;
    if (!port) return;
    client = runStandin(`ws://127.0.0.1:${port}/ws?role=board&public=1&standin=${STANDIN_SECRET}${realCode ? `&want=${realCode}` : ""}`);
  }, 1000).unref();
}

// GET /api/status: is the demo board (a QNX started with byodd -p) connected right now, and its join link, so the
// site can show its QR, and say live only while a real QNX is connected. Private boards never show here.
// ponytail: anyone can connect a board with public=1; add a shared secret if a stranger ever does.
export function status() {
  const demo = [...boards.entries()].find(([, b]) => b.open);
  if (!demo) return { live: false, phones: 0 };
  const [code, b] = demo;
  return { live: !b.standin, ...(b.standin && { standin: true }), phones: b.phones.size, join: { code, url: b.url } }; // the stand-in is never "live" (rule 4)
}
