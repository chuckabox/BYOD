// The scripted phone for qnx/selftest.c. Joins the board with this code, sends a changing tilt ten times a second,
// taps a at 6 s and 7 s, then goes quiet at 10 s without leaving (like a locked phone), and leaves at 16 s.
//   node scripts/selftest-phone.mjs <code> [relay]      (default relay: our live site)
// Run /data/byod/selftest <phone> on QNX as soon as it prints which phone it is.
const [code, relay = "wss://byod-va9q.onrender.com"] = process.argv.slice(2);
if (!code) { console.error("usage: node scripts/selftest-phone.mjs <code> [relay]"); process.exit(2); }
const ws = new WebSocket(`${relay}/ws?role=phone&code=${code.toUpperCase()}`);
const send = (m) => ws.send(JSON.stringify(m));
const at = (s, f) => setTimeout(f, s * 1000);

ws.addEventListener("open", () => send({ t: "hello", caps: ["motion", "buttons"], kind: "other" }));
ws.addEventListener("close", () => process.exit(0));
ws.addEventListener("message", ({ data }) => {
  const m = JSON.parse(data);
  if (m.t !== "status") return;
  if (m.board !== "live") { console.error("the board is gone"); process.exit(1); }
  console.log(`joined as phone ${m.phone}: run  selftest ${m.phone}  on QNX now`);
  let seq = 0;
  const samples = setInterval(() => send({ t: "motion", seq, ms: Date.now(), ax: 0, ay: 9.8, az: 0, beta: seq++ % 90, gamma: 5 }), 100);
  for (const s of [6, 7]) at(s, () => { send({ t: "button", id: "A", down: true }); at(0.05, () => send({ t: "button", id: "A", down: false })); });
  at(10, () => { clearInterval(samples); console.log("quiet now, as if locked"); });
  at(16, () => ws.close());
});
