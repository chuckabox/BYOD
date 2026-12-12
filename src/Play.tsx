// The playground at /play: your own phone joins our QNX demo board through this page's QR, and
// the page shows only the phones that joined through it (the relay's watcher). A friend can scan the
// same code and add theirs: every phone moves in a strip under the bar, and the one
// you pick is drawn big, with the callouts. The buttons ask QNX to buzz it, write on it, flip its torch or beep it,
// and QNX does the write. Says "live" only while QNX and the phone really are.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { QUIET_MS, useWatcher, type Live } from "./useWatcher.ts";
import { useDemo } from "./useDemo.ts";
import { Foot, Nav } from "./Site.tsx";
import { JoinQR, touch } from "./JoinQR.tsx";
import { ScanPopup } from "./ScanPopup.tsx";
import { PhoneDrawing } from "./PhoneDrawing.tsx";
import { Phone3D } from "./Phone3D.tsx";
import type { Prog } from "./protocol.ts";

const BUZZ_MS = 300;

// Re-renders every half second, for "quiet" and "4 s ago".
function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  return now;
}

// Starts one of the codelab's C programs on our QNX for this phone, or stops it. Both labels sit in the same spot, so
// the button keeps its width when it flips to stop.
function Run({ prog, label, stop, n, running, can, go }: {
  prog: Prog; label: string; stop: string; n: string; running?: string; can: boolean; go: (what: Prog) => void;
}) {
  const on = running === prog;
  return (
    <button className={on ? "go running" : "go"} aria-pressed={on} disabled={!can} onClick={() => go(prog)}>
      <span className="lab"><span>{label}</span><span>{stop}</span></span><code>./{prog} {n}</code>
    </button>
  );
}

// Words you type, written to the phone's screen by QNX. The code line is the shell command that does the same.
function Say({ path, can, send }: { path: string; can: boolean; send: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form className="say" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { send(text); setText(""); } }}>
      <input value={text} onChange={(e) => setText(e.target.value)} maxLength={256} placeholder="type a message" aria-label="a message for the phone's screen" disabled={!can} />
      <button className="go" disabled={!can || !text.trim()}>write it from QNX<code>echo "{text.trim() ? (text.length > 18 ? `${text.slice(0, 18)}...` : text) : "..."}" &gt; {path}</code></button>
    </form>
  );
}

// tick: flash the value when it changes, so you see what just happened (not for tilt, which changes all the time).
function Value({ name, value, file, side, on, idle, tick, children }: {
  name: string; value?: string; file: string; side: "l" | "r"; on?: boolean; idle?: boolean; tick?: string; children?: ReactNode;
}) {
  return (
    <div className={`callout ${side}${on ? " on" : ""}`}>
      <b>{name}</b>
      {value !== undefined && <span key={tick} className={idle ? "val idle" : tick ? "val tick" : "val"}>{value}</span>}
      <code>{file}</code>
      {children}
    </div>
  );
}

export function Play() {
  const { state, ask, drop } = useWatcher(location.hash.slice(1).toUpperCase() || undefined); // #TAG: from the landing page
  const url = "url" in state ? state.url : undefined;
  const demo = useDemo(url);
  useEffect(() => { document.title = "BYOD playground: your phone, live on QNX"; }, []);
  const now = useNow();
  const all = state.stage === "live" ? state.phones : [];
  const real = all.filter((p) => p.phone !== demo.id);
  const demoLive = all.find((p) => p.phone === demo.id);
  const [pick, setPick] = useState<string>(); // a phone's number, or "demo"
  const picked = real.find((p) => p.phone === pick);
  // A phone that joins is drawn big straight away, over the demo: it's what you scanned for. A friend's phone joining
  // later never takes the view from yours.
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const joined = real.find((p) => !seen.current.has(p.phone));
    if (joined && (pick === "demo" || !seen.current.size)) setPick(joined.phone);
    seen.current = new Set(real.map((p) => p.phone));
  }, [real.map((p) => p.phone).join()]);
  // your phone, once it joins, takes over an untouched pick. With no phone on the way (no #tag), the demo is the
  // usual first view, so it shows while QNX answers too.
  const isDemo = (!!url || (state.stage === "finding" && !location.hash)) && (pick === "demo" || (!picked && !real.length));
  const live = isDemo ? demoLive : picked ?? real[0]; // a friend joining never takes your callouts
  const quiet = live ? now - live.seen > QUIET_MS : false;
  const go = (what: Parameters<typeof ask>[1], text?: string) => live && ask(live.phone, what, text);
  const n = live?.phone ?? (isDemo ? "N" : "1");
  const run = { n, running: live?.running, can: !!live && !quiet, go };
  const path = (f: string) => `/dev/phone/${n}/${f}`;
  const held = live ? [...live.held].sort() : [];
  const ago = (at: number) => `${Math.round((now - at) / 1000)} s ago`;
  const can = !!live && !quiet;
  const offline = (p: Live) => now - p.seen > QUIET_MS;

  // The status line, above the phone it's about.
  const status: [string, ReactNode, string?] =
    state.stage === "finding" && !isDemo ? ["", "\u00a0"] : // blank until known, so no placeholder words swap out
    state.stage === "off" ? ["", "our QNX is offline", "probably restarting, back in a few minutes"] :
    isDemo ? ([live && !quiet ? "live" : "", "demo phone: drag it to tilt, click a to d", live && !quiet ? `it's phone ${n} on our QNX, like a real phone` : "it joins our QNX the moment you touch it, like a real phone"]) :
    !live ? ["", "QNX is live, waiting for your phone"] :
    quiet ? ["", `phone ${n} is offline: its screen locked, its page closed or it lost signal`] : ["live", `phone ${n}, connected to our QNX`];

  return (
    <div className="play-page">
      <Nav here="play" />
      <main className="play" aria-labelledby="play">
        <div className="bar">
          <h1 id="play">playground</h1>
          <p>Your own phone, live on our QNX. Tip it and tap a to d to watch QNX read it, and press a button here to have QNX write back.</p>
        </div>

        {state.stage === "finding" && ( // hold the strip's place while QNX answers, so nothing moves
          <div className="strip" aria-hidden="true">
            <span className="thumb wait"><span className="mini"><Phone3D><PhoneDrawing tilt="0 0" live={false} /></Phone3D></span><span className="tag">phone</span></span>
          </div>
        )}
        {url && (
          <div className="strip" aria-label="phones on this code">
            {[...real].sort((a, b) => +a.phone - +b.phone).map((p) => (
              <button key={p.phone} className={offline(p) ? "thumb offline" : "thumb"} aria-pressed={!isDemo && p === live} onClick={() => setPick(p.phone)}>
                <span className="mini" aria-hidden="true">
                  <Phone3D o={p.o} torch={p.torch}>
                    <PhoneDrawing phone={p.phone} live={!offline(p)} pressed={[...p.held].sort()[0]} screen={p.screen} tilt={p.tilt ?? "0 0"} torch={p.torch} />
                  </Phone3D>
                </span>
                <span className="tag">phone {p.phone}{offline(p) ? ", offline" : ""}</span>
              </button>
            ))}
            <button className="thumb" aria-pressed={isDemo} onClick={() => setPick("demo")}>
              <span className="mini" aria-hidden="true">
                <Phone3D o={demo.o} torch={!!demoLive?.torch}>
                  <PhoneDrawing name="demo" live={!!demo.id} pressed={demo.down?.toLowerCase()} screen={demoLive?.screen ?? []} tilt={`${demo.o.beta.toFixed(0)} ${demo.o.gamma.toFixed(0)}`} torch={!!demoLive?.torch} />
                </Phone3D>
              </span>
              <span className="tag">demo</span>
            </button>
            <a className="add" href={touch ? url : undefined}> {/* a link only on a touch screen: tapped on a phone, it joins that phone */}
              <JoinQR url={url} />
              <span>{real.length ? `scan with a friend's phone to add ${real.length === 1 ? "a second" : "another"} microcontroller` : "scan with your phone to add it as a microcontroller"}</span>
            </a>
          </div>
        )}

        <div className="anatomy">
          <div className="side">
            <Value name="screen" side="l" file={path("screen")}> {/* no value: the drawn phone shows its screen right beside this */}
              <button className="go" disabled={!can} onClick={() => go("hello")}>say hello from QNX<code>echo hello from QNX &gt; {path("screen")}</code></button>
              <Say path={path("screen")} can={can} send={(text) => go("say", text)} />
            </Value>
            <Value name="buttons" side="l" file={path("buttons")} on={!quiet && held.length > 0} idle={!live || quiet} tick={held.join("")}
              value={live ? (held.length ? `${held.join(" ")} down` : "none down") : "nothing yet"}>
              <Run prog="button" label="count my taps" stop="stop counting" {...run} />
              <Run prog="keys" label="a to d play notes" stop="stop the notes" {...run} />
            </Value>
            <Value name="buzzer" side="l" file={path("buzz")} idle={!live?.buzz || quiet} tick={String(live?.buzz?.at ?? "")}
              value={live?.buzz ? `${live.buzz.ms} ms, ${ago(live.buzz.at)}` : "not buzzed yet"}>
              <button className="go" disabled={!can} onClick={() => go("buzz")}>buzz it from QNX<code>echo {BUZZ_MS} &gt; {path("buzz")}</code></button>
            </Value>
          </div>

          <div className="play-centre">
            <p className={status[0] ? "phone-state live" : "phone-state"} aria-live="polite">
              {status[0] && <i aria-hidden="true" />}{status[1]}{status[2] && <small>{status[2]}</small>}
            </p>
            {isDemo ? (
              <div className={`carry demo${demo.id && quiet ? " offline" : ""}`} {...demo.drag}>
                <Phone3D o={demo.o} torch={!!demoLive?.torch}>
                  <PhoneDrawing name={demo.id ? `demo, phone ${demo.id}` : "demo"} live={!!demo.id && !quiet} onKey={demo.key} pressed={demo.down?.toLowerCase()} screen={demoLive?.screen ?? []}
                    tilt={`${demo.o.beta.toFixed(0)} ${demo.o.gamma.toFixed(0)}`} torch={!!demoLive?.torch} />
                </Phone3D>
                {/* always there, hidden until it joins, so the phone above never moves when it does */}
                <button className="drop" hidden={!demo.id} onPointerDown={(e) => e.stopPropagation()} onClick={demo.leave}>disconnect the demo phone</button>
              </div>
            ) : live ? (
              <div key={`${live.phone}-${live.shake}`} className={`carry${live.shake ? " shake" : ""}${quiet ? " offline" : ""}`}>
                <Phone3D o={live.o} torch={live.torch && !quiet}>
                  <PhoneDrawing phone={live.phone} live={!quiet} pressed={quiet ? "" : held[0]} screen={live.screen} tilt={live.tilt ?? "0 0"} torch={live.torch} />
                </Phone3D>
                <button className="drop" onClick={() => drop(live.phone)}>disconnect phone {live.phone}</button>
              </div>
            ) : state.stage === "finding" && location.hash ? (
              <div className="carry handover" aria-label="connecting to your phone"><PhoneDrawing screen={["connected to QNX"]} tilt="0 0" /></div>
            ) : state.stage === "off" ? (
              <p className="play-off">Leave this page open and it joins QNX again by itself, or <a href="/#setup">set up BYOD on your own QNX</a>.</p>
            ) : null}
          </div>

          <div className="side">
            <Value name="tilt" side="r" file={path("tilt")} on={!!live?.tilt && !quiet} idle={!live?.tilt || quiet} value={live?.tilt ?? "nothing yet"}>
              <Run prog="tilt_alarm" label="tilt alarm" stop="stop the alarm" {...run} />
              <Run prog="theremin" label="tilt to play a tone" stop="stop the tone" {...run} />
            </Value>
            <Value name="torch" side="r" file={path("torch")} on={!!live?.torch && !quiet} idle={!live?.torch || quiet} tick={String(live?.torch)} value={live?.torch ? "on" : "off"}>
              <button className="go" disabled={!can} onClick={() => go("torch")}>{live?.torch ? "switch it off" : "switch it on"} from QNX<code>echo {live?.torch ? 0 : 1} &gt; {path("torch")}</code></button>
              <Run prog="blink" label="blink it" stop="stop blinking" {...run} />
            </Value>
            <Value name="speaker" side="r" file={path("sound")} idle={!live?.sound || quiet} tick={String(live?.sound?.at ?? "")}
              value={live?.sound ? `${live.sound.hz} Hz for ${live.sound.ms} ms, ${ago(live.sound.at)}` : "no tone yet"}>
              <button className="go" disabled={!can} onClick={() => go("beep")}>beep it from QNX<code>echo 440 300 &gt; {path("sound")}</code></button>
              <Run prog="buzzer" label="play a scale" stop="stop the scale" {...run} />
            </Value>
          </div>
        </div>
      </main>

      <section className="next" aria-labelledby="next">
        <div>
          <h2 id="next">now on your own QNX</h2>
          <p>Each value above is a file QNX reads or writes. <a href="/#setup">Set up BYOD</a> on yours and a shell loop reads the same.</p>
        </div>
        <pre>{"while true; do\n  cat /dev/phone/1/buttons\n  sleep 0.2\ndone"}</pre>
      </section>
      <Foot />
      <ScanPopup url={url} joined={real.length > 0} onDemo={() => setPick("demo")} />
    </div>
  );
}
