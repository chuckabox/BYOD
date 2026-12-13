// The stand-in: a small board in our web server that answers the playground's phones like byodd would, while our
// real QNX is offline (our PC can't stay on through judging, and QNX's licence keeps it off rented servers). It is
// never called QNX: the relay marks its board, and while it answers every page drops "QNX" and "live" (rule 4),
// saying only "connected". The relay starts it
// only when no real QNX board has been connected for a while, and drops it the moment a real one joins.
// It does what qnx/byodd.c and qnx/examples/*.c do for the playground: the join greeting, buzz, torch, screen,
// sound, the six programs, and pausing a program while its phone is quiet (byodd's -t 1500 dropout).
import { WebSocket } from "ws";

const QUIET_MS = 1500; // byodd's default -t: a phone silent this long is gone, and programs wait for it
const BUZZ_MS = 300;
const PENTA = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24]; // theremin.c: A minor pentatonic from A3, two octaves
const SCALE = [262, 294, 330, 349, 392, 440, 494, 523, 494, 440, 392, 349, 330, 294, 262]; // buzzer.c
const NOTES = [262, 330, 392, 523]; // keys.c: a to d
const ANSWERS = [ // answer.c
  ["yes", 0], ["definitely", 0], ["QNX says yes", 0], ["yes, at top priority", 0],
  ["no", 1], ["not a chance", 1], ["QNX says no", 1], ["no, and that's final", 1],
  ["maybe", 2], ["ask again", 2], ["too soon to tell", 2], ["try again after a reboot", 2],
];

// url: the relay's board link for the stand-in (ws://localhost:<port>/ws?role=board&public=1&standin=<secret>&want=CODE).
export function runStandin(url) {
  const ws = new WebSocket(url);
  const phones = new Map(); // id -> its latest state and the program running for it
  const send = (m) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m));
  const write = (phone, t, rest) => send({ t, phone, ...rest });
  const fresh = (p) => Date.now() - p.seen <= QUIET_MS;

  function stop(id) {
    const p = phones.get(id);
    if (!p?.prog) return;
    clearInterval(p.timer);
    if (p.prog === "blink") write(id, "torch", { on: (p.torch = false) }); // blink.c leaves the torch off
    p.prog = "";
    p.timer = undefined;
    send({ t: "running", phone: id, prog: "" });
  }

  // One program per phone; asking for the one that runs stops it (byodd's rule).
  function run(id, prog) {
    const p = phones.get(id);
    if (!p) return;
    const again = p.prog === prog;
    stop(id);
    if (again) return;
    p.prog = prog;
    p.count = [0, 0, 0, 0];
    send({ t: "running", phone: id, prog });
    if (prog === "blink") p.timer = setInterval(() => fresh(p) && write(id, "torch", { on: (p.torch = !p.torch) }), 500);
    if (prog === "theremin") p.timer = setInterval(() => {
      if (!fresh(p)) return;
      const t = Math.min(Math.max(p.beta, -30), 120);
      const note = Math.round(((t + 30) / 150) * (PENTA.length - 1));
      write(id, "sound", { hz: Math.round(220 * 2 ** (PENTA[note] / 12)), ms: 530 });
    }, 550);
    if (prog === "buzzer") {
      let i = 0;
      p.timer = setInterval(() => {
        if (i < SCALE.length) return write(id, "sound", { hz: SCALE[i++], ms: 250 });
        write(id, "buzz", { ms: 150 });
        stop(id); // it ends by itself, like buzzer.c
      }, 300);
    }
    if (prog === "answer") {
      write(id, "screen", { text: "ask a yes or no question\nthen shake me" });
      p.last = -1;
      p.calm = Date.now();
      p.timer = setInterval(() => {
        if (!fresh(p) || Date.now() < p.calm) return;
        const jolt = Math.abs(Math.hypot(p.ax, p.ay, p.az) - 9.81);
        const turn = (a, b) => Math.abs(((a - b + 540) % 360) - 180); // the short way round
        const whip = Math.max(turn(p.beta, p.wasBeta), turn(p.gamma, p.wasGamma));
        p.wasBeta = p.beta;
        p.wasGamma = p.gamma;
        if (jolt <= 7 && whip <= 25) return;
        let i;
        do i = Math.floor(Math.random() * ANSWERS.length); while (i === p.last);
        p.last = i;
        const [text, says] = ANSWERS[i];
        write(id, "screen", { text });
        if (says === 0) { write(id, "sound", { hz: 659, ms: 140 }); setTimeout(() => write(id, "sound", { hz: 880, ms: 220 }), 160); }
        else if (says === 1) write(id, "buzz", { ms: 400 });
        else write(id, "sound", { hz: 330, ms: 250 });
        p.calm = Date.now() + 2000; // let the answer be read before the next shake counts
      }, 40);
      p.wasBeta = p.beta;
      p.wasGamma = p.gamma;
    }
  }

  // A new press of a to d, for the two programs that read the buttons.
  function press(id, key) {
    const p = phones.get(id);
    const i = "ABCD".indexOf(key);
    if (!p || i < 0) return;
    if (p.prog === "button") {
      const n = ++p.count[i];
      write(id, "screen", { text: `${"abcd"[i]} pressed ${n} time${n === 1 ? "" : "s"}` });
    }
    if (p.prog === "keys") write(id, "sound", { hz: NOTES[i], ms: 250 });
  }

  ws.on("message", (data) => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    const id = m.phone;
    if (m.t === "joined") {
      phones.set(id, { seen: Date.now(), beta: 0, gamma: 0, ax: 0, ay: 0, az: 9.81, torch: false, held: new Set(), prog: "" });
      return write(id, "screen", { text: `connected\nyou're phone ${id}` });
    }
    const p = phones.get(id);
    if (!p) return;
    if (m.t === "left") { stop(id); return phones.delete(id); }
    if (m.t === "motion" || m.t === "beat") {
      p.seen = Date.now();
      if (m.t === "motion") Object.assign(p, { beta: m.beta, gamma: m.gamma, ax: m.ax, ay: m.ay, az: m.az });
      return;
    }
    if (m.t === "button") {
      p.seen = Date.now();
      if (m.down && !p.held.has(m.id)) press(id, m.id);
      return m.down ? p.held.add(m.id) : p.held.delete(m.id);
    }
    if (m.t !== "ask") return;
    if (["blink", "button", "answer", "buzzer", "keys", "theremin"].includes(m.what)) return run(id, m.what);
    if (m.what === "buzz") write(id, "buzz", { ms: BUZZ_MS });
    if (m.what === "hello") write(id, "screen", { text: "hello" });
    if (m.what === "torch") write(id, "torch", { on: (p.torch = !p.torch) });
    if (m.what === "beep") write(id, "sound", { hz: 440, ms: 300 });
    if (m.what === "say") write(id, "screen", { text: String(m.text ?? "").replace(/\\n/g, "\n") });
  });
  ws.on("close", () => { for (const id of phones.keys()) stop(id); });
  ws.on("error", () => {});
  return ws;
}
