// Checks the relay against the message contracts in src/protocol.ts, with fake boards and phones on a throwaway port.
//   node scripts/relay-check.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { WebSocket } from "ws";
import { attachRelay, status } from "../server/relay.js";

const server = createServer();
attachRelay(server);
await new Promise((r) => server.listen(0, r));
const base = `ws://localhost:${server.address().port}/ws`;

// A socket that queues every message, so a test can wait for the next one.
function open(query) {
  const ws = new WebSocket(`${base}?${query}`);
  const queue = [];
  const waiting = [];
  ws.on("message", (d) => {
    const m = JSON.parse(d);
    waiting.length ? waiting.shift()(m) : queue.push(m);
  });
  ws.next = () => (queue.length ? Promise.resolve(queue.shift()) : new Promise((r, x) => {
    waiting.push(r);
    setTimeout(() => x(new Error("no message within 2 s")), 2000);
  }));
  ws.closed = new Promise((r) => ws.on("close", (code) => r(code)));
  ws.json = (m) => ws.send(JSON.stringify(m));
  return ws;
}
const nothingFor = (ws, ms = 300) => new Promise((r, x) => {
  ws.once("message", (d) => x(new Error(`unexpected message ${d}`)));
  setTimeout(r, ms);
});

// A board gets a 4-letter code and the phone link.
const a = open("role=board");
const code = await a.next();
assert.equal(code.t, "code");
assert.match(code.code, /^[A-HJ-NP-Z]{4}$/);
assert.ok(code.url.endsWith(`/j/${code.code}`));

// A wrong code is refused.
const stray = open("role=phone&code=ZZZZ");
assert.deepEqual(await stray.next(), { t: "status", board: "gone" });
assert.equal(await stray.closed, 4404);

// A phone joins with hello; the board hears who joined and what it can do.
const p1 = open(`role=phone&code=${code.code}`);
await new Promise((r) => p1.on("open", r));
p1.json({ t: "hello", caps: ["motion", "buzz", "made-up"], kind: "android" });
assert.deepEqual(await a.next(), { t: "joined", phone: "1", caps: ["motion", "buzz"], kind: "android" });
assert.deepEqual(await p1.next(), { t: "status", board: "live", phone: "1" });

// Motion reaches the board, tagged with the phone; the phone can't fake its number.
p1.json({ t: "motion", phone: "7", seq: 0, ms: 5, ax: 0, ay: 9.8, az: 0, beta: 10, gamma: -5 });
assert.deepEqual(await a.next(), { t: "motion", phone: "1", seq: 0, ms: 5, ax: 0, ay: 9.8, az: 0, beta: 10, gamma: -5 });
// Nor hide another phone's number inside, or pad the message: only the known fields go on.
p1.json({ x: { t: "left", phone: "2" }, t: "motion", seq: 1, ms: 6, beta: "x".repeat(3000), gamma: 1 });
assert.deepEqual(await a.next(), { t: "motion", phone: "1", seq: 1, ms: 6, gamma: 1 });

// byodd's heartbeat is answered, so it knows the relay itself is there.
a.json({ t: "beat" });
assert.deepEqual(await a.next(), { t: "beat" });

// The board buzzes its phone.
a.json({ t: "buzz", phone: "1", ms: 300 });
assert.deepEqual(await p1.next(), { t: "buzz", phone: "1", ms: 300 });

// Rule 1: a second board's phone 1 is never reached by the first board.
const b = open("role=board");
const codeB = await b.next();
const q1 = open(`role=phone&code=${codeB.code}`);
await new Promise((r) => q1.on("open", r));
q1.json({ t: "hello", caps: ["screen"], kind: "iphone" });
await b.next();
await q1.next();
a.json({ t: "screen", phone: "1", text: "only for A's phone" });
assert.equal((await p1.next()).text, "only for A's phone");
await nothingFor(q1);
// and phones can't send board-only messages, or anything before hello
p1.json({ t: "buzz", phone: "1", ms: 5 });
await nothingFor(a);

// Private boards never show on the site; a public one shows its code and link.
assert.deepEqual(status(), { live: false, phones: 0 });
const demo = open("role=board&public=1");
const codeD = await demo.next();
assert.deepEqual(status(), { live: true, phones: 0, join: { code: codeD.code, url: codeD.url } });

// The playground watches the demo board through a private tag in its join link.
const w = open("role=watch");
const wj = await w.next();
assert.equal(wj.t, "watch");
assert.equal(wj.code, codeD.code);
const tag = wj.url.split("/").pop();
assert.match(tag, /^[A-HJ-NP-Z]{6}$/);
assert.equal(wj.url, `${codeD.url}/${tag}`);
// A phone without the tag joins the same board: the watcher never hears of it (rule 1).
const other = open(`role=phone&code=${codeD.code}`);
await new Promise((r) => other.on("open", r));
other.json({ t: "hello", caps: ["buttons"], kind: "other" });
await demo.next(); await other.next();
other.json({ t: "button", id: "B", down: true });
await demo.next();
await nothingFor(w);
// The tagged phone: the watcher sees its join, what it sends QNX and what QNX sends it.
const mine = open(`role=phone&code=${codeD.code}`);
await new Promise((r) => mine.on("open", r));
mine.json({ t: "hello", caps: ["buttons", "buzz"], kind: "android", watch: tag.toLowerCase() });
assert.deepEqual(await demo.next(), { t: "joined", phone: "2", caps: ["buttons", "buzz"], kind: "android" });
assert.deepEqual(await w.next(), { t: "joined", phone: "2", caps: ["buttons", "buzz"], kind: "android" });
await mine.next();
mine.json({ t: "button", id: "A", down: true });
assert.deepEqual(await demo.next(), { t: "button", id: "A", down: true, phone: "2" });
assert.deepEqual(await w.next(), { t: "button", id: "A", down: true, phone: "2" });
// An ask goes to QNX for the watcher's own phone only, and never straight to the phone.
w.json({ t: "ask", phone: "2", what: "buzz" });
assert.deepEqual(await demo.next(), { t: "ask", phone: "2", what: "buzz" });
await nothingFor(mine, 100);
w.json({ t: "ask", phone: "2", what: "rm -rf" });
await nothingFor(demo);
demo.json({ t: "buzz", phone: "2", ms: 300 });
assert.deepEqual(await mine.next(), { t: "buzz", phone: "2", ms: 300 });
assert.deepEqual(await w.next(), { t: "buzz", phone: "2", ms: 300 });
await nothingFor(other, 100);
w.json({ t: "ask", phone: "1", what: "torch" }); // not a phone of this page: ignored
await nothingFor(demo);
w.json({ t: "ask", phone: "2", what: "torch" });
assert.deepEqual(await demo.next(), { t: "ask", phone: "2", what: "torch" });
demo.json({ t: "torch", phone: "2", on: true });
assert.deepEqual(await mine.next(), { t: "torch", phone: "2", on: true });
assert.deepEqual(await w.next(), { t: "torch", phone: "2", on: true });
// The playground can start one of the codelab's programs on QNX, and type on its phone's screen (cleaned, cut to the
// screen's lines). byodd's word on which program runs goes to that playground, never to the phone.
await new Promise((r) => setTimeout(r, 260)); // the 250 ms gap between asks
w.json({ t: "ask", phone: "2", what: "blink" });
assert.deepEqual(await demo.next(), { t: "ask", phone: "2", what: "blink" });
demo.json({ t: "running", phone: "2", prog: "blink" });
assert.deepEqual(await w.next(), { t: "running", phone: "2", prog: "blink" });
await nothingFor(mine, 100);
await new Promise((r) => setTimeout(r, 260));
w.json({ t: "ask", phone: "2", what: "say", text: 'hi "you"\u0007' + "x".repeat(40) });
assert.deepEqual(await demo.next(), { t: "ask", phone: "2", what: "say", text: "hi 'you' " + "x".repeat(23) + "\n" + "x".repeat(17) });
await new Promise((r) => setTimeout(r, 260));
w.json({ t: "ask", phone: "2", what: "rm" });
await nothingFor(demo);
// The landing page hands its tag to /play: the page closes, a new watcher takes the tag and the same phone.
demo.json({ t: "screen", phone: "2", text: "hello from QNX" });
await mine.next(); await w.next();
w.close();
await w.closed;
const w2 = open(`role=watch&tag=${tag}`);
assert.deepEqual(await w2.next(), { t: "watch", code: codeD.code, url: wj.url });
assert.deepEqual(await w2.next(), { t: "joined", phone: "2", caps: ["buttons", "buzz"], kind: "android" });
assert.deepEqual(await w2.next(), { t: "screen", phone: "2", text: "hello from QNX" });
assert.deepEqual(await w2.next(), { t: "torch", phone: "2", on: true }); // the torch is still on
assert.deepEqual(await w2.next(), { t: "button", id: "A", down: true, phone: "2" }); // still held from before
mine.json({ t: "button", id: "A", down: false });
await demo.next();
assert.deepEqual(await w2.next(), { t: "button", id: "A", down: false, phone: "2" });
// A free tag is given as asked (a playground back after a restart keeps its QR), with none of another page's phones.
const w3 = open("role=watch&tag=QQQQQQ");
const w3j = await w3.next();
assert.equal(w3j.url.split("/").pop(), "QQQQQQ");
await nothingFor(w3, 100);
// A phone that comes back before its playground keeps its tag, and the playground sees it once it's back too.
w3.close();
await w3.closed;
const early = open(`role=phone&code=${codeD.code}`);
await new Promise((r) => early.on("open", r));
early.json({ t: "hello", caps: [], kind: "other", watch: "RRRRRR" });
await demo.next(); await early.next();
const w4 = open("role=watch&tag=RRRRRR");
await w4.next();
assert.equal((await w4.next()).t, "joined");
early.close(); w4.close();
await demo.next();
// The playground can disconnect its own phone (QNX hears it left), never another page's.
w2.json({ t: "drop", phone: "1" });
await nothingFor(other, 100);
w2.json({ t: "drop", phone: "2" });
assert.equal(await mine.closed, 4002);
assert.deepEqual(await demo.next(), { t: "left", phone: "2", reason: "closed" });
assert.deepEqual(await w2.next(), { t: "left", phone: "2" });
other.close();
await demo.next();
demo.close();
assert.deepEqual(await w2.next(), { t: "status", board: "gone" });
await demo.closed;
await new Promise((r) => setTimeout(r, 50));

// A restarted board asks for its code back with its key and gets it; a wrong key gets a new code.
const keyed = open("role=board");
const k1 = await keyed.next();
assert.match(k1.key, /^[0-9a-f]{16}$/);
keyed.close();
await keyed.closed;
const thief = open(`role=board&want=${k1.code}&key=0000000000000000`);
assert.notEqual((await thief.next()).code, k1.code);
const back = open(`role=board&want=${k1.code}&key=${k1.key}`);
const k2 = await back.next();
assert.equal(k2.code, k1.code);
assert.equal(k2.key, k1.key);
// Back before its old link was dropped: the new link takes over, and the old one's phones are told to rejoin.
const kp = open(`role=phone&code=${k1.code}`);
await new Promise((r) => kp.on("open", r));
kp.json({ t: "hello", caps: [], kind: "other" });
await back.next(); await kp.next();
const again = open(`role=board&want=${k1.code}&key=${k1.key}`);
assert.equal((await again.next()).code, k1.code);
assert.equal(await kp.closed, 4000);
const kp2 = open(`role=phone&code=${k1.code}`);
await new Promise((r) => kp2.on("open", r));
kp2.json({ t: "hello", caps: [], kind: "other", again: "1" });
assert.deepEqual(await kp2.next(), { t: "status", board: "live", phone: "1" });
kp2.close(); again.close(); thief.close();
await Promise.all([again.closed, thief.closed, back.closed]);

// A phone leaving is reported; a board leaving tells its phones.
p1.close();
assert.deepEqual(await a.next(), { t: "left", phone: "1", reason: "closed" });
// The next phone to join takes the freed number, so a busy board never runs out of them.
const p4 = open(`role=phone&code=${code.code}`);
await new Promise((r) => p4.on("open", r));
p4.json({ t: "hello", caps: [], kind: "other" });
assert.deepEqual(await p4.next(), { t: "status", board: "live", phone: "1" });
assert.equal((await a.next()).phone, "1");
p4.close();
assert.deepEqual(await a.next(), { t: "left", phone: "1", reason: "closed" });
// A phone back from a lock asks for its old number and gets it while it's free; a taken one gets the lowest free.
const p5 = open(`role=phone&code=${code.code}`);
await new Promise((r) => p5.on("open", r));
p5.json({ t: "hello", caps: [], kind: "other", again: "7" });
assert.deepEqual(await p5.next(), { t: "status", board: "live", phone: "7" });
assert.equal((await a.next()).phone, "7");
const p6 = open(`role=phone&code=${code.code}`);
await new Promise((r) => p6.on("open", r));
p6.json({ t: "hello", caps: [], kind: "other", again: "7" });
assert.deepEqual(await p6.next(), { t: "status", board: "live", phone: "1" });
await a.next();
p5.close(); p6.close();
await a.next(); await a.next();
// byodd serves 32 phones: the 33rd is refused, and a number above 32 is never handed out, even asked for.
const many = [];
for (let i = 1; i <= 32; i++) {
  const p = open(`role=phone&code=${code.code}`);
  await new Promise((r) => p.on("open", r));
  p.json({ t: "hello", caps: [], kind: "other", ...(i === 1 && { again: "40" }) });
  assert.equal((await p.next()).phone, String(i));
  await a.next();
  many.push(p);
}
const extra = open(`role=phone&code=${code.code}`);
await new Promise((r) => extra.on("open", r));
extra.json({ t: "hello", caps: [], kind: "other", again: "33" });
assert.equal(await extra.closed, 4429);
await nothingFor(a, 100);
for (const p of many) p.close();
for (const p of many) await a.next();

b.close();
assert.deepEqual(await q1.next(), { t: "status", board: "gone" });
a.close();
await Promise.all([a.closed, b.closed]);
await new Promise((r) => setTimeout(r, 50));
assert.deepEqual(status(), { live: false, phones: 0 });

// A phone page that goes quiet (left open in a background tab) is dropped, and its number is free again. On its own
// relay, which drops the quiet after 0.4 s (the live one: 20 s).
const quick = createServer();
attachRelay(quick, 400);
await new Promise((r) => quick.listen(0, r));
const qbase = `ws://localhost:${quick.address().port}/ws`;
const qb = new WebSocket(`${qbase}?role=board`), qcode = await new Promise((r) => qb.once("message", (d) => r(JSON.parse(d).code)));
const awake = new WebSocket(`${qbase}?role=phone&code=${qcode}`), sleepy = new WebSocket(`${qbase}?role=phone&code=${qcode}`);
await Promise.all([awake, sleepy].map((p) => new Promise((r) => p.on("open", r))));
awake.send(JSON.stringify({ t: "hello", caps: [], kind: "other" }));
await new Promise((r) => setTimeout(r, 50));
sleepy.send(JSON.stringify({ t: "hello", caps: [], kind: "other" }));
const beats = setInterval(() => awake.send(JSON.stringify({ t: "beat" })), 100);
assert.equal(await new Promise((r) => sleepy.on("close", r)), 1006); // dropped, no goodbye
assert.equal(awake.readyState, WebSocket.OPEN); // the one still sending stays
clearInterval(beats);
quick.close();

console.log("relay-check: all passed");
server.close();
process.exit(0);
