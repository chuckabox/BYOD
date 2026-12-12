// The playground at /play (DESIGN.md, mock C2): your own phone joins our QNX demo board through this page's QR, and
// the page shows only the phones that joined through it (the relay's watcher, PLAN piece 11a). A friend can scan the
// same code and add theirs: every phone moves in a strip under the bar (mock A of mocks/play-many.html), and the one
// you pick is drawn big, with the callouts. The buttons ask QNX to buzz it, write on it, flip its torch or beep it,
// and QNX does the write. Says "live" only while QNX and the phone really are.
import { useEffect, useState, type ReactNode } from "react";
import { QUIET_MS, useWatcher } from "./useWatcher.ts";
import { Nav } from "./Site.tsx";
import { JoinQR } from "./JoinQR.tsx";
import { PhoneDrawing } from "./PhoneDrawing.tsx";
import { Phone3D } from "./Phone3D.tsx";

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
  const now = useNow();
  const phones = state.stage === "live" ? state.phones : [];
  const [pick, setPick] = useState<string>();
  const live = phones.find((p) => p.phone === pick) ?? phones[0]; // a friend joining never takes your callouts
  const quiet = live ? now - live.seen > QUIET_MS : false;
  const go = (what: Parameters<typeof ask>[1]) => live && ask(live.phone, what);
  const n = live?.phone ?? "1";
  const path = (f: string) => `/dev/phone/${n}/${f}`;
  const held = live ? [...live.held].sort() : [];
  const ago = (at: number) => `${Math.round((now - at) / 1000)} s ago`;
  const can = !!live && !quiet;

  const stateLine =
    state.stage === "finding" ? "\u00a0" : // blank until known, so no placeholder words swap out
    state.stage === "off" ? "our QNX is offline" :
    state.stage === "waiting" ? "QNX is live, waiting for your phone" :
    state.stage === "left" ? "your phone left" :
    quiet ? `phone ${n} is offline` : phones.length > 1 ? `${phones.length} phones on our QNX, showing phone ${n}` : `phone ${n} joined our QNX`;

  return (
    <div className="play-page">
      <Nav here="play" />
      <main className="play" aria-labelledby="play">
        <div className="bar">
          <h1 id="play">playground</h1>
          <p>Your own phone, live on our QNX. Tip it and tap a to d to watch QNX read it, and press a button here to have QNX write back.</p>
          <span className={live && !quiet ? "state live" : state.stage === "waiting" ? "state live" : "state"} aria-live="polite">
            <i aria-hidden="true" />{stateLine}
          </span>
        </div>

        {state.stage === "finding" && location.hash && ( // coming from the landing page with a phone: hold the strip's place
          <div className="strip" aria-hidden="true">
            <span className="thumb wait"><span className="mini"><Phone3D><PhoneDrawing tilt="0 0" /></Phone3D></span><span className="tag">phone</span></span>
          </div>
        )}
        {state.stage === "live" && (
          <div className="strip" aria-label="phones on this code">
            {[...phones].sort((a, b) => +a.phone - +b.phone).map((p) => (
              <button key={p.phone} className={now - p.seen > QUIET_MS ? "thumb offline" : "thumb"} aria-pressed={p === live} onClick={() => setPick(p.phone)}>
                <span className="mini" aria-hidden="true">
                  <Phone3D o={p.o} torch={p.torch}>
                    <PhoneDrawing phone={p.phone} pressed={[...p.held].sort()[0]} screen={p.screen} tilt={p.tilt ?? "0 0"} torch={p.torch} />
                  </Phone3D>
                </span>
                <span className="tag">phone {p.phone}{now - p.seen > QUIET_MS ? ", offline" : ""}</span>
              </button>
            ))}
            <a className="add" href={state.url}>
              <JoinQR url={state.url} />
              <span>scan with a friend's phone to add {phones.length === 1 ? "a second" : "another"} board</span>
            </a>
          </div>
        )}

        <div className="anatomy">
          <div className="side">
            <Value name="screen" side="l" file={path("screen")}> {/* no value: the drawn phone shows its screen right beside this */}
              <button className="go" disabled={!can} onClick={() => go("hello")}>say hello from QNX<code>echo hello from QNX &gt; {path("screen")}</code></button>
            </Value>
            <Value name="buttons" side="l" file={path("buttons")} on={!quiet && held.length > 0} idle={!live || quiet} tick={held.join("")}
              value={live ? (held.length ? `${held.join(" ")} down` : "none down") : "nothing yet"} />
            <Value name="buzzer" side="l" file={path("buzz")} idle={!live?.buzz || quiet} tick={String(live?.buzz?.at ?? "")}
              value={live?.buzz ? `${live.buzz.ms} ms, ${ago(live.buzz.at)}` : "not buzzed yet"}>
              <button className="go" disabled={!can} onClick={() => go("buzz")}>buzz it from QNX<code>echo {BUZZ_MS} &gt; {path("buzz")}</code></button>
            </Value>
          </div>

          <div className="play-centre">
            {live ? (
              <div key={`${live.phone}-${live.shake}`} className={`carry${live.shake ? " shake" : ""}${quiet ? " offline" : ""}`}>
                {quiet && <p className="offline-tag" role="status">phone {live.phone} is offline: its screen locked, its page closed or it lost signal. QNX reads it as gone until it's back.</p>}
                <Phone3D o={live.o} torch={live.torch && !quiet}>
                  <PhoneDrawing phone={live.phone} pressed={quiet ? "" : held[0]} screen={live.screen} tilt={live.tilt ?? "0 0"} torch={live.torch} />
                </Phone3D>
                <button className="drop" onClick={() => drop(live.phone)}>disconnect phone {live.phone}</button>
              </div>
            ) : state.stage === "finding" && location.hash ? (
              <div className="carry handover" aria-label="connecting to your phone"><PhoneDrawing screen={["connected to QNX"]} tilt="0 0" /></div>
            ) : state.stage === "waiting" || state.stage === "left" ? (
              <a className="play-qr" href={state.url}>
                <JoinQR url={state.url} />
                <span>{state.stage === "left" ? "Scan it again to bring your phone back." : "Scan this with your phone's camera and tap join. Your phone shows up here, and only here."}</span>
              </a>
            ) : (
              <p className="play-off">
                {state.stage === "finding" ? null : <>Our QNX is offline, so there's nothing to join. This page tries again every few seconds, or you can <a href="/#setup">set up BYOD on your own QNX</a>.</>}
              </p>
            )}
          </div>

          <div className="side">
            <Value name="tilt" side="r" file={path("tilt")} on={!!live?.tilt && !quiet} idle={!live?.tilt || quiet} value={live?.tilt ?? "nothing yet"} />
            <Value name="torch" side="r" file={path("torch")} on={!!live?.torch && !quiet} idle={!live?.torch || quiet} tick={String(live?.torch)} value={live?.torch ? "on" : "off"}>
              <button className="go" disabled={!can} onClick={() => go("torch")}>{live?.torch ? "switch it off" : "switch it on"} from QNX<code>echo {live?.torch ? 0 : 1} &gt; {path("torch")}</code></button>
            </Value>
            <Value name="speaker" side="r" file={path("sound")} idle={!live?.sound || quiet} tick={String(live?.sound?.at ?? "")}
              value={live?.sound ? `${live.sound.hz} Hz for ${live.sound.ms} ms, ${ago(live.sound.at)}` : "no tone yet"}>
              <button className="go" disabled={!can} onClick={() => go("beep")}>beep it from QNX<code>echo 440 300 &gt; {path("sound")}</code></button>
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
      <footer className="foot"><span>BYOD, MIT licence</span><span>made for the QNX Global Hackathon 2026</span></footer>
    </div>
  );
}
