// The site at /: the spec sheet (DESIGN.md). Says "live" only while a real QNX board is connected (CLAUDE.md rule 4).
import { useEffect, useState } from "react";
import type { SiteStatus } from "./protocol.ts";
import { PhoneDrawing } from "./PhoneDrawing.tsx";

const REPO = "https://github.com/chuckabox/QNX-Hackathon";
const LEFT = [
  ["screen", "8 lines of text from QNX", "screen"],
  ["buttons a to d", "tap, and QNX reads it", "buttons"],
  ["buzzer", "vibrate for any ms", "buzz"],
] as const;
const RIGHT = [
  ["torch", "your LED, on the back", "torch"],
  ["tilt and shake", "the motion sensor", "tilt"],
  ["speaker", "a tone at any pitch", "sound"],
] as const;

function useStatus() {
  const [s, setS] = useState<SiteStatus>();
  useEffect(() => {
    const get = () => fetch("/api/status").then((r) => r.json()).then(setS, () => setS(undefined));
    get();
    const t = setInterval(get, 5000);
    return () => clearInterval(t);
  }, []);
  return s;
}

function Callout({ name, what, file, side }: { name: string; what: string; file: string; side: "l" | "r" }) {
  return (
    <div className={`callout ${side}`}>
      <b>{name}</b>
      <span>{what}</span>
      <code>/dev/phone/1/{file}</code>
    </div>
  );
}

export function Site() {
  const status = useStatus();
  const phones = status?.phones ?? 0;
  return (
    <>
      <nav className="nav">
        <a className="brand" href="/">byod</a>
        <a href="#specs">how it works<small>files, pairing, dropouts</small></a>
        <a href={REPO}>codelab<small>hardware 101</small></a>
        <a href={REPO}>source<small>github, MIT</small></a>
      </nav>

      <main>
        <section className="stage" aria-labelledby="hero">
          <h1 id="hero">your phone is the board.</h1>
          <div className="anatomy">
            <div className="side">{LEFT.map(([n, w, f]) => <Callout key={f} name={n} what={w} file={f} side="l" />)}</div>
            <div className="drawn"><PhoneDrawing pressed="a" /></div>
            <div className="side">{RIGHT.map(([n, w, f]) => <Callout key={f} name={n} what={w} file={f} side="r" />)}</div>
          </div>
        </section>

        <section className="join" aria-live="polite">
          <div>
            <h2>scan it with yours. <b>bring your own device.</b></h2>
            <p>Start QNX with byodd running and it shows a code. Point your phone's camera at it and your phone joins as the next board. Nothing to install.</p>
          </div>
          <p className={status?.live ? "state live" : "state"}>
            <i aria-hidden="true" />
            {status === undefined ? "checking for QNX" : status.live ? `QNX 8.0 is live right now, ${phones} ${phones === 1 ? "phone" : "phones"} joined` : "QNX is off right now"}
          </p>
        </section>

        <section className="specs" aria-labelledby="specs">
          <div>
            <h2 id="specs">specifications</h2>
            <p>Everything a beginner's first board does. QNX sees it as plain files.</p>
          </div>
          <table>
            <tbody>
              <tr><th>inputs</th><td>tilt and shake, four buttons<code>files: tilt, motion, buttons</code></td></tr>
              <tr><th>outputs</th><td>8 × 32 text screen, buzzer, torch, speaker<code>files: screen, buzz, torch, sound</code></td></tr>
              <tr><th>phones</th><td>as many as join, numbered in order<code>/dev/phone/1, /dev/phone/2, and on</code></td></tr>
              <tr><th>dropouts</th><td>lock the phone and QNX is told it's gone, never fed old numbers<code>status: gone</code></td></tr>
              <tr><th>works on</th><td>Android Chrome, everything. iPhone Safari: no buzz or torch</td></tr>
              <tr><th>price</th><td>the phone in your pocket</td></tr>
            </tbody>
          </table>
        </section>

        <section className="first" aria-labelledby="first">
          <h2 id="first">first program:<br />one line</h2>
          <pre><i># tip the phone</i>{"\n"}$ cat /dev/phone/1/tilt{"\n"}<em>12 -4</em>{"\n"}<i># make it buzz</i>{"\n"}$ echo 300 &gt; /dev/phone/1/buzz</pre>
        </section>
      </main>

      <footer className="foot">
        <span>byod, MIT licence</span>
        <span>made for the QNX Global Hackathon 2026</span>
      </footer>
    </>
  );
}
