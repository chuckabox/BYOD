// The phone page at /j/<code>: joins the QNX board with that code, streams motion and the a to d buttons, and
// buzzes, shows text, lights the torch or plays a tone on command. The look is the site's spec sheet.
import { useEffect, useRef, useState } from "react";
import type { Beat, Button, Cap, Hello, Motion, ToPhone } from "../protocol.ts";

type Stage = "ready" | "joining" | "live" | "gone" | "left"; // left: you, or the playground, disconnected it
const SEND_EVERY_MS = 33; // about 30 a second
const BEAT_EVERY = 15; // sends: with no new motion (refused, or none), a beat every half second, so QNX doesn't mark it gone
const KEYS = ["A", "B", "C", "D"] as const;

type Asks = { requestPermission?: () => Promise<string> };
const canVibrate = typeof navigator !== "undefined" && "vibrate" in navigator;

// A square wave, like the piezo buzzer on a real board. A phone that can't vibrate (an iPhone) plays a low one for
// the buzz instead.
export function beep(audio: AudioContext, ms: number, hz = 150) {
  const tone = audio.createOscillator();
  const gain = audio.createGain();
  tone.type = "square";
  tone.frequency.value = hz;
  gain.gain.value = 0.15;
  tone.connect(gain).connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + ms / 1000);
}

// The torch is the back camera's light, which a web page can only reach through a camera track (Chrome on Android).
// No frames are ever read. Returns the track if it has a torch.
async function torchTrack() {
  const stream = await navigator.mediaDevices?.getUserMedia({ video: { facingMode: { ideal: "environment" } } }).catch(() => undefined);
  const track = stream?.getVideoTracks()[0];
  if (track && (track.getCapabilities() as { torch?: boolean }).torch) return track;
  stream?.getTracks().forEach((t) => t.stop());
}

const kind = (): Hello["kind"] =>
  /iPhone|iPad/.test(navigator.userAgent) ? "iphone" : /Android/.test(navigator.userAgent) ? "android" : "other";

export function Phone({ code, tag }: { code: string; tag?: string }) {
  const [stage, setStage] = useState<Stage>("ready");
  const [phone, setPhone] = useState<string>();
  useEffect(() => { document.title = phone ? `BYOD: phone ${phone}` : "BYOD: join as a microcontroller"; }, [phone]);
  const [text, setText] = useState("");
  const [tilt, setTilt] = useState<{ beta: number; gamma: number }>();
  const [down, setDown] = useState<string[]>([]); // every key a finger is on: several can be held at once
  const held = useRef(new Set<string>());
  const [buzzing, setBuzzing] = useState(false);
  const [torch, setTorch] = useState<"off" | "on" | "on-screen">("off");
  const [motionDenied, setMotionDenied] = useState(false);
  const [standin, setStandin] = useState(false); // our web server's backup answers, not QNX: no QNX or live claim
  useEffect(() => { // before joining: our public code answered by the backup, so the heading doesn't claim QNX
    fetch("/api/status").then(r => r.json()).then((s: { standin?: true; join?: { code: string } }) => {
      if (s.standin && s.join?.code === code.toUpperCase()) setStandin(true);
    }).catch(() => {});
  }, [code]);
  const [full, setFull] = useState(false); // refused: this QNX already has all the phones it takes
  const [linkLost, setLinkLost] = useState(false); // gone because this phone's own link dropped, not because QNX left
  const ws = useRef<WebSocket>(null);
  const stop = useRef<() => void>(null);
  const sound = useRef<AudioContext>(undefined);
  const rejoin = useRef<() => void>(null);
  const had = useRef<string>(undefined); // the number QNX gave this phone, asked for again after a lock
  // Dropped after it had joined (QNX restarting, the site redeploying, a blip): it tries again by itself every 5 s
  // for 5 minutes. byodd keeps its code across a restart, so the same code works again.
  const retry = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tries = useRef(0);
  const [auto, setAuto] = useState(false);

  useEffect(() => () => { clearTimeout(retry.current); stop.current?.(); }, []);

  // A locked screen freezes the page and usually drops its link. Coming back, it joins again by itself (a fresh
  // number if the old one was given away), so nobody has to find a button.
  useEffect(() => {
    const back = () => document.visibilityState === "visible" && rejoin.current?.();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);

  async function join() {
    clearTimeout(retry.current);
    stop.current?.(); // never two links at once
    held.current.clear(); // a key held when the link dropped is let go
    setDown([]);
    stop.current = null;
    setStage("joining");
    // iPhone asks permission for motion and for orientation, and only from a tap, so both asks (and the sound)
    // start here, before anything awaits.
    const asks = [DeviceMotionEvent as unknown as Asks, DeviceOrientationEvent as unknown as Asks].map((E) => E.requestPermission?.());
    sound.current ??= "AudioContext" in window ? new AudioContext() : undefined; // made in the first tap, so it may play
    const audio = sound.current;
    audio?.resume();
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback"; // Safari: play the buzz tone even with the phone on silent
    const answers = await Promise.all(asks.map((p) => p?.catch(() => "denied")));
    const light = kind() === "android" ? await torchTrack() : undefined; // iPhone pages can't reach the torch at all
    const asked = asks.some(Boolean);
    const motionOk = asked ? answers.every((a) => a === undefined || a === "granted") : "DeviceMotionEvent" in window;
    setMotionDenied(asked && !motionOk);
    const caps: Cap[] = ["screen", "buttons"];
    if (motionOk) caps.push("motion");
    if (canVibrate || audio) caps.push("buzz");
    if (audio) caps.push("sound");
    caps.push("torch"); // without a real one, the screen is the light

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
    let idle = 0;
    const timer = setInterval(() => {
      if (socket.readyState !== WebSocket.OPEN) return;
      if (!latest.fresh) {
        if (++idle % BEAT_EVERY === 0) socket.send(JSON.stringify({ t: "beat" } satisfies Beat));
        return;
      }
      idle = 0;
      latest.fresh = false;
      const m: Motion = { t: "motion", seq: seq++, ms: Math.round(performance.now()), ax: latest.ax, ay: latest.ay, az: latest.az, alpha: latest.alpha, beta: latest.beta, gamma: latest.gamma };
      socket.send(JSON.stringify(m));
      setTilt({ beta: latest.beta, gamma: latest.gamma });
    }, SEND_EVERY_MS);
    let wake: WakeLockSentinel | undefined;
    navigator.wakeLock?.request("screen").then((w) => (wake = w), () => {}); // keep the phone awake while joined
    stop.current = () => {
      clearInterval(timer);
      light?.stop();
      removeEventListener("devicemotion", onMotion);
      removeEventListener("deviceorientation", onOrientation);
      wake?.release();
      socket.close();
    };

    socket.onopen = () => {
      const hello: Hello = { t: "hello", caps, kind: kind(), ...(tag && { watch: tag }), ...(had.current && { again: had.current }) };
      socket.send(JSON.stringify(hello));
      if (motionOk) {
        addEventListener("devicemotion", onMotion);
        addEventListener("deviceorientation", onOrientation);
      }
    };
    let noBoard = false; // "gone" before a number: no QNX has this code (Render's proxy can turn the 4404 close into a 1006)
    socket.onmessage = (e) => {
      const m = JSON.parse(e.data) as ToPhone;
      if (m.t === "status") {
        if (m.board === "gone" && !m.phone && !had.current) noBoard = true;
        setStage(m.board);
        setStandin(!!m.standin);
        if (m.phone) setPhone((had.current = m.phone));
        if (m.board === "live") { tries.current = 0; setAuto(false); }
        if (m.board === "live" && canVibrate) navigator.vibrate(60); // a tap you can feel when it connects
      } else if (m.t === "buzz") {
        const ms = Math.min(Math.max(m.ms, 1), 2000);
        if (canVibrate) navigator.vibrate(ms);
        else if (audio) beep(audio, ms);
        setBuzzing(true); // shown too, for phones that can't vibrate
        setTimeout(() => setBuzzing(false), ms);
      } else if (m.t === "torch") {
        setTorch(m.on ? (light ? "on" : "on-screen") : "off");
        light?.applyConstraints({ advanced: [{ torch: m.on } as MediaTrackConstraintSet] }).catch(() => setTorch(m.on ? "on-screen" : "off"));
      } else if (m.t === "sound") {
        if (audio) beep(audio, Math.min(Math.max(m.ms, 1), 2000), Math.min(Math.max(m.hz, 20), 20000));
      } else if (m.t === "screen") {
        setText(m.text.split("\n").slice(0, 8).map((l) => l.slice(0, 32)).join("\n"));
      }
    };
    socket.onclose = (e) => {
      if (ws.current !== socket) return; // an older link closing late
      stop.current?.();
      stop.current = null;
      setTorch("off");
      if (e.code === 4002) leave(); // the playground disconnected it
      else {
        setFull(e.code === 4429);
        setLinkLost(!noBoard && ![4000, 4404, 4429].includes(e.code)); // 4000: the board left; 4404: no board with this code; 4429: full
        setStage("gone");
        const again = !!had.current && e.code !== 4429 && tries.current++ < 60;
        setAuto(again);
        if (again) retry.current = setTimeout(() => ws.current === socket && join(), 5000);
      }
    };
    rejoin.current = () => {
      if (ws.current !== socket) return;
      if (socket.readyState === WebSocket.OPEN) navigator.wakeLock?.request("screen").then((w) => (wake = w), () => {}); // the lock let it go
      else if (socket.readyState > WebSocket.OPEN) join(); // closed or closing
    };
  }

  // Disconnects on purpose: QNX hears this phone left, and nothing rejoins until you tap join again.
  function leave() {
    clearTimeout(retry.current);
    setAuto(false);
    rejoin.current = null;
    ws.current = null; // so the closing link's own handler doesn't call it lost
    stop.current?.();
    stop.current = null;
    setTorch("off");
    setStage("left");
  }

  // Each key's press and release, sent the moment they happen. A release can arrive twice (a cancel after an up),
  // and that second one is ignored.
  function press(id: (typeof KEYS)[number], isDown: boolean) {
    if (held.current.has(id) === isDown) return;
    if (isDown) held.current.add(id);
    else held.current.delete(id);
    setDown([...held.current]);
    if (isDown && canVibrate && !buzzing) navigator.vibrate(8); // a tick under your finger, unless QNX is buzzing it
    const b: Button = { t: "button", id, down: isDown };
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(b));
  }

  const live = stage === "live";
  const where = phone ? `phone ${phone} on ${code.toLowerCase()}` : code.toLowerCase();

  return (
    <main className={`pp${buzzing ? " buzzing" : ""}${torch === "on-screen" ? " lit" : ""}`}>
      <header className="pp-bar">
        <b>BYOD</b>
        <span>{where}</span>
        {(live || stage === "gone" || stage === "left") && (
          <span className={live && !standin ? "pp-state live" : "pp-state"}><i aria-hidden="true" />{live ? (standin ? "connected" : "live") : stage === "left" ? "disconnected" : linkLost ? "offline" : full ? "QNX full" : "QNX offline"}</span>
        )}
      </header>

      {(stage === "ready" || stage === "joining") && (
        <>
          <h1 className="pp-title">be the microcontroller<br /><b>{standin ? "for this code." : "for this QNX."}</b></h1>
          <table className="pp-table">
            <tbody>
              <tr><th>reads</th><td>tilt, four buttons</td></tr>
              <tr><th>writes</th><td>this screen, buzz{canVibrate ? "" : " (as a short tone on this phone)"}, the LED, a tone</td></tr>
              <tr><th>keeps</th><td>nothing, and you leave by closing the page</td></tr>
            </tbody>
          </table>
          <div className="pp-go">
            <button onClick={join} disabled={stage === "joining"}>{stage === "joining" ? "joining" : "join as a microcontroller"}</button>
            <p>{kind() === "android" ? "your phone asks to use the camera. that's only to switch the LED on and off, and no picture is ever taken" : "your phone may ask to allow motion"}</p>
          </div>
        </>
      )}

      {live && (
        <>
          <p className="pp-ok"><i aria-hidden="true" />{standin ? "connected" : "connected to QNX"}. you're phone {phone}.</p>
          <p className="pp-label">screen</p>
          <pre className="pp-sheet">{text || (standin ? "nothing on screen yet" : "nothing from QNX yet")}</pre>
          <p className="pp-label">buttons</p>
          <div className="pp-keys">
            {KEYS.map((k) => (
              <button
                key={k}
                className={down.includes(k) ? "down" : undefined}
                onPointerDown={(e) => { press(k, true); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* held anyway */ } }} // held even if the finger wobbles off
                onPointerUp={() => press(k, false)}
                onPointerCancel={() => press(k, false)}
                onLostPointerCapture={() => press(k, false)}
                onContextMenu={(e) => e.preventDefault()} // no long-press menu
              >
                {k.toLowerCase()}
              </button>
            ))}
          </div>
          <p className="pp-label">LED</p>
          <p className={torch === "off" ? "pp-lamp" : "pp-lamp on"}>
            {torch === "off" ? "off" : torch === "on" ? "on, the light on the back" : "on. this phone's LED is out of reach, so the screen is the light"}
          </p>
          <footer className="pp-foot">
            <span>{tilt ? `tilt ${tilt.beta.toFixed(0)} ${tilt.gamma.toFixed(0)}` : motionDenied ? "motion wasn't allowed, so no tilt" : "this phone sends no tilt"}</span>
            <button className="pp-leave" onClick={leave}>disconnect</button>
          </footer>
        </>
      )}

      {stage === "left" && (
        <>
          <p className="pp-msg" aria-live="polite">This phone is disconnected{phone ? `, so QNX lists phone ${phone} as gone` : ""}. Nothing is sent until you join again.</p>
          <div className="pp-go">
            <button onClick={join}>join again</button>
          </div>
        </>
      )}

      {stage === "gone" && (
        <>
          {text && <><p className="pp-label">screen, last seen</p><pre className="pp-sheet stale">{text}</pre></>}
          <p className="pp-msg" aria-live="polite">
            {full ? "This QNX already has 32 phones, the most it takes. Try again once one leaves." : auto ? (linkLost ? "This phone lost its link to QNX. It's joining again by itself." : "The QNX you joined is offline, probably restarting. This phone joins it again by itself when it's back.") : linkLost ? "This phone lost its link to QNX (a locked screen or lost signal). It joins again when you come back, or tap try again." : phone ? "The QNX you joined is offline. Its last screen is greyed out above." : "There's no QNX with this code right now. Check it's running, then try again."}
          </p>
          <div className="pp-go">
            <button onClick={join}>try again</button>
          </div>
        </>
      )}
    </main>
  );
}
