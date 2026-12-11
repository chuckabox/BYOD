// The phone page at /j/<code>: joins the QNX board with that code, streams motion, and buzzes or shows text on
// command. Thin on purpose (PLAN piece 4); buttons, torch and sound arrive in piece 9, the look in piece 8.
import { useEffect, useRef, useState } from "react";
import type { Cap, Hello, Motion, ToPhone } from "../protocol.ts";

type Stage = "ready" | "joining" | "live" | "gone";
const SEND_EVERY_MS = 33; // about 30 a second

const kind = (): Hello["kind"] =>
  /iPhone|iPad/.test(navigator.userAgent) ? "iphone" : /Android/.test(navigator.userAgent) ? "android" : "other";

export function Phone({ code }: { code: string }) {
  const [stage, setStage] = useState<Stage>("ready");
  const [phone, setPhone] = useState<string>();
  const [text, setText] = useState("");
  const [tilt, setTilt] = useState<{ beta: number; gamma: number }>();
  const [buzzing, setBuzzing] = useState(false);
  const ws = useRef<WebSocket>(null);
  const stop = useRef<() => void>(null);

  useEffect(() => () => stop.current?.(), []);

  async function join() {
    setStage("joining");
    // iPhone asks permission for motion, and only from a tap.
    const motionPermission = (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission;
    const motionOk = motionPermission ? (await motionPermission().catch(() => "denied")) === "granted" : "DeviceMotionEvent" in window;
    const caps: Cap[] = ["screen"];
    if (motionOk) caps.push("motion");
    if ("vibrate" in navigator) caps.push("buzz");

    const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?role=phone&code=${code}`);
    ws.current = socket;
    const latest = { ax: 0, ay: 0, az: 0, beta: 0, gamma: 0, fresh: false };
    let seq = 0;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (a?.x == null) return;
      Object.assign(latest, { ax: a.x, ay: a.y ?? 0, az: a.z ?? 0, fresh: true });
    };
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.beta == null) return;
      Object.assign(latest, { beta: e.beta, gamma: e.gamma ?? 0, fresh: true });
    };
    const timer = setInterval(() => {
      if (!latest.fresh || socket.readyState !== WebSocket.OPEN) return;
      latest.fresh = false;
      const m: Motion = { t: "motion", seq: seq++, ms: Math.round(performance.now()), ax: latest.ax, ay: latest.ay, az: latest.az, beta: latest.beta, gamma: latest.gamma };
      socket.send(JSON.stringify(m));
      setTilt({ beta: latest.beta, gamma: latest.gamma });
    }, SEND_EVERY_MS);
    const wake = await navigator.wakeLock?.request("screen").catch(() => undefined); // keep the phone awake while joined
    stop.current = () => {
      clearInterval(timer);
      removeEventListener("devicemotion", onMotion);
      removeEventListener("deviceorientation", onOrientation);
      wake?.release();
      socket.close();
    };

    socket.onopen = () => {
      const hello: Hello = { t: "hello", caps, kind: kind() };
      socket.send(JSON.stringify(hello));
      if (motionOk) {
        addEventListener("devicemotion", onMotion);
        addEventListener("deviceorientation", onOrientation);
      }
    };
    socket.onmessage = (e) => {
      const m = JSON.parse(e.data) as ToPhone;
      if (m.t === "status") {
        setStage(m.board);
        if (m.phone) setPhone(m.phone);
      } else if (m.t === "buzz") {
        const ms = Math.min(Math.max(m.ms, 1), 2000);
        navigator.vibrate?.(ms);
        setBuzzing(true); // shown too, for phones that can't vibrate
        setTimeout(() => setBuzzing(false), ms);
      } else if (m.t === "screen") {
        setText(m.text.split("\n").slice(0, 8).map((l) => l.slice(0, 32)).join("\n"));
      }
    };
    socket.onclose = () => {
      stop.current?.();
      setStage("gone");
    };
  }

  return (
    <main className={buzzing ? "buzzing" : undefined}>
      <h1>BYOD</h1>
      <p>Board <strong>{code}</strong>{phone && <> · you're phone {phone}</>}</p>
      {stage === "ready" && <button onClick={join}>Join as a device</button>}
      {stage === "joining" && <p aria-live="polite">Joining...</p>}
      {stage === "gone" && (
        <>
          <p aria-live="polite">The board isn't there. Check QNX is running, then try again.</p>
          <button onClick={join}>Try again</button>
        </>
      )}
      {stage === "live" && (
        <>
          <p aria-live="polite">Joined. QNX can read you now: tilt the phone.</p>
          <p>{tilt ? `tilt ${tilt.beta.toFixed(0)}° ${tilt.gamma.toFixed(0)}°` : "No motion yet (desktop browsers have none)."}</p>
          {text && <pre className="screen">{text}</pre>}
        </>
      )}
    </main>
  );
}
