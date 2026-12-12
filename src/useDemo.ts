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
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// url: the watcher's join link, /j/<code>/<tag>.
export function useDemo(url?: string) {
  const [id, setId] = useState<string>();
  const [o, setO] = useState(REST);
  const [down, setDown] = useState<string>();
  const pose = useRef(REST);
  const ws = useRef<WebSocket | null>(null);
  const audio = useRef<AudioContext>(undefined);
  const from = useRef<{ x: number; y: number; o: Orientation }>(null);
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
        const { alpha, beta, gamma } = pose.current; // gravity as the phone's own sensor would feel it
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
      from.current = { x: e.clientX, y: e.clientY, o: pose.current };
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      if (!from.current) return;
      const { x, y, o: o0 } = from.current;
      pose.current = { alpha: 0, beta: clamp(o0.beta - (e.clientY - y) * PER_PX, -80, 100), gamma: clamp(o0.gamma + (e.clientX - x) * PER_PX, -85, 85) };
      setO(pose.current);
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
