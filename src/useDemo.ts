// The playground's demo phone: for anyone with no phone to hand. The page itself joins our QNX as a phone, through
// the relay like any other (role=phone, with this page's tag), the first time you drag the drawn phone or press a
// key, so a visitor who only looks never adds a board. Dragging tilts it, a to d press, and it sends motion 30
// times a second like a real phone, so QNX reads it live and marks it gone when the page stops (rule 2). QNX's
// buzz and tone play here; its screen and torch writes show on the drawing, through the watcher.
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { Button, Hello, Motion, ToPhone } from "./protocol.ts";
import type { Orientation } from "./Phone3D.tsx";
import { beep } from "./phone/Phone.tsx";

const G = 9.81;
const rad = Math.PI / 180;
const REST: Orientation = { alpha: 0, beta: 25, gamma: 0 }; // lying back a little, screen towards you
const PER_PX = 0.4; // degrees of tilt per pixel dragged
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180; // any angle into -180..180

// A drag turns the phone freely: up and down tips it over (pitch), side to side rolls it (roll), all the way round.
// A real phone reports beta in -180..180 and gamma in -90..90, so a roll past 90 is written the way a real phone
// would: (alpha, beta, gamma) and (alpha + 180, 180 - beta, gamma + 180) are the same turn.
function pose(pitch: number, roll: number): Orientation {
  const beta = wrap(pitch), gamma = wrap(roll);
  return gamma >= -90 && gamma < 90 ? { alpha: 0, beta, gamma } : { alpha: 180, beta: wrap(180 - beta), gamma: wrap(gamma + 180) };
}

// url: the watcher's join link, /j/<code>/<tag>.
export function useDemo(url?: string) {
  const [id, setId] = useState<string>();
  const [o, setO] = useState(REST);
  const [down, setDown] = useState<string>();
  const turn = useRef({ pitch: REST.beta, roll: REST.gamma }); // the drag so far, unbounded
  const ws = useRef<WebSocket | null>(null);
  const audio = useRef<AudioContext>(undefined);
  const from = useRef<{ x: number; y: number; pitch: number; roll: number }>(null);
  const held = useRef<string>(undefined);
  const link = url?.match(/\/j\/([A-Z]{4})\/([A-Z]{6})/i);

  useEffect(() => () => ws.current?.close(), []);

  function send(m: Motion | Button) {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m));
  }

  function join() {
    if (!link || ws.current) return;
    audio.current ??= "AudioContext" in window ? new AudioContext() : undefined; // made in the tap, so it may play
    audio.current?.resume();
    const s = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?role=phone&code=${link[1]}`);
    ws.current = s;
    let seq = 0;
    let timer: ReturnType<typeof setInterval>;
    s.onopen = () => {
      const hello: Hello = { t: "hello", caps: ["motion", "buttons", "screen", "buzz", "torch", "sound"], kind: "other", watch: link[2] };
      s.send(JSON.stringify(hello));
      if (held.current) send({ t: "button", id: held.current as Button["id"], down: true }); // pressed before the link opened
      timer = setInterval(() => {
        const { alpha, beta, gamma } = pose(turn.current.pitch, turn.current.roll); // gravity as the phone's own sensor would feel it
        const m: Motion = {
          t: "motion", seq: seq++, ms: Math.round(performance.now()), alpha, beta, gamma,
          ax: -G * Math.sin(gamma * rad) * Math.cos(beta * rad), ay: G * Math.sin(beta * rad), az: G * Math.cos(beta * rad) * Math.cos(gamma * rad),
        };
        send(m);
      }, 33);
    };
    s.onmessage = (e) => {
      const m = JSON.parse(e.data) as ToPhone;
      if (m.t === "status" && m.phone) setId(m.phone);
      else if (m.t === "buzz" && audio.current) beep(audio.current, Math.min(Math.max(m.ms, 1), 2000));
      else if (m.t === "sound" && audio.current) beep(audio.current, Math.min(Math.max(m.ms, 1), 2000), Math.min(Math.max(m.hz, 20), 20000));
    };
    s.onclose = () => {
      clearInterval(timer);
      if (ws.current !== s) return;
      ws.current = null;
      setId(undefined);
    };
  }

  function leave() {
    const s = ws.current;
    ws.current = null;
    s?.close();
    setId(undefined);
  }

  const drag = {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      join();
      e.currentTarget.setPointerCapture(e.pointerId);
      from.current = { x: e.clientX, y: e.clientY, ...turn.current };
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      if (!from.current) return;
      const f = from.current;
      turn.current = { pitch: f.pitch - (e.clientY - f.y) * PER_PX, roll: f.roll + (e.clientX - f.x) * PER_PX };
      setO(pose(turn.current.pitch, turn.current.roll));
    },
    onPointerUp() {
      from.current = null;
    },
  };

  function key(k: string, isDown: boolean) {
    if (isDown) join();
    setDown((held.current = isDown ? k : undefined));
    send({ t: "button", id: k as Button["id"], down: isDown });
  }

  return { id, o, down, drag, key, leave, can: !!link };
}
