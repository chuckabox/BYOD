// The playground at /play (DESIGN.md, mock C2): your own phone joins our QNX demo board through this page's QR, and
// the page shows only that phone (the relay's watcher, PLAN piece 11a). The 3D phone copies yours; the buttons ask
// QNX to buzz it, write on it, flip its torch or beep it, and QNX does the write. Says "live" only while QNX and your phone really are.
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

function Value({ name, value, file, side, on, idle, children }: {
  name: string; value: string; file: string; side: "l" | "r"; on?: boolean; idle?: boolean; children?: ReactNode;
}) {
  return (
    <div className={`callout ${side}${on ? " on" : ""}`}>
      <b>{name}</b>
      <span className={idle ? "val idle" : "val"}>{value}</span>
      <code>{file}</code>
      {children}
    </div>
  );
}

export function Play() {
  const { state, ask } = useWatcher(location.hash.slice(1).toUpperCase() || undefined); // #TAG: from the landing page
  const now = useNow();
  const live = state.stage === "live" ? state.live : undefined;
  const quiet = live ? now - live.seen > QUIET_MS : false;
  const n = live?.phone ?? "1";
  const path = (f: string) => `/dev/phone/${n}/${f}`;
  const held = live ? [...live.held].sort() : [];
  const ago = (at: number) => `${Math.round((now - at) / 1000)} s ago`;
  const can = !!live && !quiet;

  const stateLine =
    state.stage === "finding" ? "looking for our QNX" :
    state.stage === "off" ? "our QNX is off right now" :
    state.stage === "waiting" ? "QNX is live, waiting for your phone" :
    state.stage === "left" ? "your phone left" :
    quiet ? `no word from phone ${n}` : `phone ${n} joined our QNX`;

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

        <div className="anatomy">
          <div className="side">
            <Value name="screen" side="l" file={path("screen")} value={live?.screen.at(-1) || "nothing yet"} idle={!live?.screen.length || quiet}>
              <button className="go" disabled={!can} onClick={() => ask("hello")}>say hello from QNX<code>echo hello from QNX &gt; {path("screen")}</code></button>
            </Value>
            <Value name="buttons" side="l" file={path("buttons")} on={!quiet && held.length > 0} idle={!live || quiet}
              value={live ? (held.length ? `${held.join(" ")} down` : "none down") : "nothing yet"} />
            <Value name="buzzer" side="l" file={path("buzz")} idle
              value={live?.buzz ? `${live.buzz.ms} ms, ${ago(live.buzz.at)}` : "not buzzed yet"}>
              <button className="go" disabled={!can} onClick={() => ask("buzz")}>buzz it from QNX<code>echo {BUZZ_MS} &gt; {path("buzz")}</code></button>
            </Value>
          </div>

          <div className="play-centre">
            {live ? (
              <div key={live.shake} className={live.shake ? "shake" : undefined}>
                <Phone3D o={live.o} torch={live.torch && !quiet}>
                  <PhoneDrawing pressed={quiet ? "" : held[0]} screen={live.screen} tilt={live.tilt ?? "0 0"} torch={live.torch} />
                </Phone3D>
              </div>
            ) : state.stage === "waiting" || state.stage === "left" ? (
              <a className="play-qr" href={state.url}>
                <JoinQR url={state.url} />
                <span>{state.stage === "left" ? "Scan it again to bring your phone back." : "Scan this with your phone's camera and tap join. Your phone shows up here, and only here."}</span>
              </a>
            ) : (
              <p className="play-off">
                {state.stage === "finding" ? "Looking for our QNX." : <>Our QNX is off right now, so there's nothing to join. This page tries again every few seconds, or you can <a href="/#setup">set up BYOD on your own QNX</a>.</>}
              </p>
            )}
          </div>

          <div className="side">
            <Value name="tilt" side="r" file={path("tilt")} on={!!live?.tilt && !quiet} idle={!live?.tilt || quiet} value={live?.tilt ?? "nothing yet"} />
            <Value name="torch" side="r" file={path("torch")} on={!!live?.torch && !quiet} idle={!live?.torch || quiet} value={live?.torch ? "on" : "off"}>
              <button className="go" disabled={!can} onClick={() => ask("torch")}>{live?.torch ? "switch it off" : "switch it on"} from QNX<code>echo {live?.torch ? 0 : 1} &gt; {path("torch")}</code></button>
            </Value>
            <Value name="speaker" side="r" file={path("sound")} idle
              value={live?.sound ? `${live.sound.hz} Hz for ${live.sound.ms} ms, ${ago(live.sound.at)}` : "no tone yet"}>
              <button className="go" disabled={!can} onClick={() => ask("beep")}>beep it from QNX<code>echo 440 300 &gt; {path("sound")}</code></button>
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
