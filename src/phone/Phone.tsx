// The phone page at /j/<code>: joins the QNX board with that code, streams motion and the a to d buttons, and
// buzzes or shows text on command. The look is DESIGN.md's spec sheet. Torch and sound arrive in piece 9.
import { useEffect, useRef, useState } from "react";
import type { Button, Cap, Hello, Motion, ToPhone } from "../protocol.ts";

type Stage = "ready" | "joining" | "live" | "gone";
const SEND_EVERY_MS = 33; // about 30 a second
const KEYS = ["A", "B", "C", "D"] as const;

type Asks = { requestPermission?: () => Promise<string> };
const canVibrate = typeof navigator !== "undefined" && "vibrate" in navigator;

// A phone that can't vibrate (an iPhone) plays a short low tone for the buzz instead.
function beep(audio: AudioContext, ms: number) {
  const tone = audio.createOscillator();
  const gain = audio.createGain();
  tone.type = "square";
  tone.frequency.value = 150;
  gain.gain.value = 0.15;
  tone.connect(gain).connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + ms / 1000);
}

const kind = (): Hello["kind"] =>
  /iPhone|iPad/.test(navigator.userAgent) ? "iphone" : /Android/.test(navigator.userAgent) ? "android" : "other";

export function Phone({ code, tag }: { code: string; tag?: string }) {
  const [stage, setStage] = useState<Stage>("ready");
  const [phone, setPhone] = useState<string>();
  const [text, setText] = useState("");
  const [tilt, setTilt] = useState<{ beta: number; gamma: number }>();
  const [down, setDown] = useState<string>();
  const [buzzing, setBuzzing] = useState(false);
  const [motionDenied, setMotionDenied] = useState(false);
  const ws = useRef<WebSocket>(null);
  const stop = useRef<() => void>(null);

  useEffect(() => () => stop.current?.(), []);

  async function join() {
    setStage("joining");
    // iPhone asks permission for motion and for orientation, and only from a tap, so both asks (and the sound)
    // start here, before anything awaits.
    const asks = [DeviceMotionEvent as unknown as Asks, DeviceOrientationEvent as unknown as Asks].map((E) => E.requestPermission?.());
    const audio = canVibrate || !("AudioContext" in window) ? undefined : new AudioContext();
    audio?.resume();
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback"; // Safari: play the buzz tone even with the phone on silent
    const answers = await Promise.all(asks.map((p) => p?.catch(() => "denied")));
    const asked = asks.some(Boolean);
    const motionOk = asked ? answers.every((a) => a === undefined || a === "granted") : "DeviceMotionEvent" in window;
    setMotionDenied(asked && !motionOk);
    const caps: Cap[] = ["screen", "buttons"];
    if (motionOk) caps.push("motion");
    if (canVibrate || audio) caps.push("buzz");

    const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?role=phone&code=${code}`);
    ws.current = socket;
    const latest = { ax: 0, ay: 0, az: 0, alpha: 0, beta: 0, gamma: 0, fresh: false };
    let seq = 0;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (a?.x == null) return;
      Object.assign(latest, { ax: a.x, ay: a.y ?? 0, az: a.z ?? 0, fresh: true });
    };
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.beta == null) return;
      Object.assign(latest, { alpha: e.alpha ?? 0, beta: e.beta, gamma: e.gamma ?? 0, fresh: true });
    };
    const timer = setInterval(() => {
      if (!latest.fresh || socket.readyState !== WebSocket.OPEN) return;
      latest.fresh = false;
      const m: Motion = { t: "motion", seq: seq++, ms: Math.round(performance.now()), ax: latest.ax, ay: latest.ay, az: latest.az, alpha: latest.alpha, beta: latest.beta, gamma: latest.gamma };
      socket.send(JSON.stringify(m));
      setTilt({ beta: latest.beta, gamma: latest.gamma });
    }, SEND_EVERY_MS);
    const wake = await navigator.wakeLock?.request("screen").catch(() => undefined); // keep the phone awake while joined
    stop.current = () => {
      clearInterval(timer);
      audio?.close();
      removeEventListener("devicemotion", onMotion);
      removeEventListener("deviceorientation", onOrientation);
      wake?.release();
      socket.close();
    };

    socket.onopen = () => {
      const hello: Hello = { t: "hello", caps, kind: kind(), ...(tag && { watch: tag }) };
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
        if (m.board === "live" && canVibrate) navigator.vibrate(60); // a tap you can feel when it connects
      } else if (m.t === "buzz") {
        const ms = Math.min(Math.max(m.ms, 1), 2000);
        if (canVibrate) navigator.vibrate(ms);
        else if (audio) beep(audio, ms);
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

  function press(id: (typeof KEYS)[number], isDown: boolean) {
    setDown(isDown ? id : undefined);
    const b: Button = { t: "button", id, down: isDown };
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(b));
  }

  const live = stage === "live";
  const where = phone ? `phone ${phone} on ${code.toLowerCase()}` : code.toLowerCase();

  return (
    <main className={`pp${buzzing ? " buzzing" : ""}`}>
      <header className="pp-bar">
        <b>BYOD</b>
        <span>{where}</span>
        {(live || stage === "gone") && (
          <span className={live ? "pp-state live" : "pp-state"}><i aria-hidden="true" />{live ? "live" : "QNX gone"}</span>
        )}
      </header>

      {(stage === "ready" || stage === "joining") && (
        <>
          <h1 className="pp-title">be the board<br /><b>for this QNX.</b></h1>
          <table className="pp-table">
            <tbody>
              <tr><th>reads</th><td>tilt, four buttons</td></tr>
              <tr><th>writes</th><td>this screen, buzz{canVibrate ? "" : " (as a short tone on this phone)"}</td></tr>
              <tr><th>keeps</th><td>nothing, and you leave by closing the page</td></tr>
            </tbody>
          </table>
          <div className="pp-go">
            <button onClick={join} disabled={stage === "joining"}>{stage === "joining" ? "joining" : "join as a board"}</button>
            <p>your phone may ask to allow motion</p>
          </div>
        </>
      )}

      {live && (
        <>
          <p className="pp-ok"><i aria-hidden="true" />connected to QNX. you're phone {phone}.</p>
          <p className="pp-label">screen</p>
          <pre className="pp-sheet">{text || "nothing from QNX yet"}</pre>
          <p className="pp-label">buttons</p>
          <div className="pp-keys">
            {KEYS.map((k) => (
              <button
                key={k}
                className={down === k ? "down" : undefined}
                onPointerDown={() => press(k, true)}
                onPointerUp={() => press(k, false)}
                onPointerLeave={() => down === k && press(k, false)}
              >
                {k.toLowerCase()}
              </button>
            ))}
          </div>
          <footer className="pp-foot">
            <span>{tilt ? `tilt ${tilt.beta.toFixed(0)} ${tilt.gamma.toFixed(0)}` : motionDenied ? "motion wasn't allowed, so no tilt" : "this phone sends no tilt"}</span>
            <span>keep this page open</span>
          </footer>
        </>
      )}

      {stage === "gone" && (
        <>
          {text && <><p className="pp-label">screen, last seen</p><pre className="pp-sheet stale">{text}</pre></>}
          <p className="pp-msg" aria-live="polite">
            {phone ? "The QNX you joined has stopped. Its last screen is greyed out so it's never taken for live." : "There's no QNX with this code right now. Check it's running, then try again."}
          </p>
          <div className="pp-go">
            <button onClick={join}>try again</button>
          </div>
        </>
      )}
    </main>
  );
}
