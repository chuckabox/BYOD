// A stand-in for QNX's byodd, to try a real phone before QNX is installed. Never shown to judges as QNX.
//   node scripts/fake-board.mjs [wss://<site>]      (default ws://localhost:5173, the dev server)
// Prints the phone link, logs each joined phone's tilt, and buzzes it every 3 seconds.
import { WebSocket } from "ws";

const site = process.argv[2] ?? "ws://localhost:5173";
const ws = new WebSocket(`${site}/ws?role=board`);
const phones = new Set();
let last = 0;

ws.on("message", (d) => {
  const m = JSON.parse(d);
  if (m.t === "code") console.log(`Open on the phone: ${m.url}`);
  if (m.t === "joined") { phones.add(m.phone); console.log(`phone ${m.phone} joined (${m.kind}): ${m.caps.join(", ")}`); }
  if (m.t === "left") { phones.delete(m.phone); console.log(`phone ${m.phone} left (${m.reason})`); }
  if (m.t === "button") console.log(`phone ${m.phone} button ${m.id} ${m.down ? "down" : "up"}`);
  if (m.t === "motion" && Date.now() - last > 250) {
    last = Date.now();
    console.log(`phone ${m.phone} tilt ${m.beta.toFixed(0)} ${m.gamma.toFixed(0)}`);
  }
});
setInterval(() => {
  for (const phone of phones) {
    ws.send(JSON.stringify({ t: "buzz", phone, ms: 200 }));
    ws.send(JSON.stringify({ t: "screen", phone, text: `fake board\n${new Date().toLocaleTimeString()}` }));
  }
}, 3000);
ws.on("close", () => process.exit(0));
