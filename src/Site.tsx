// The site at /: the spec sheet. Says "live" only while a real QNX board is connected.
import { useEffect, useState } from "react";
import type { SiteStatus } from "./protocol.ts";
import { PhoneDrawing } from "./PhoneDrawing.tsx";
import { HeroShell, useHeroShell } from "./HeroShell.tsx";
import { JoinQR, touch } from "./JoinQR.tsx";
import { JoinedPopup } from "./JoinedPopup.tsx";
import { Either } from "./Either.tsx";
import { tagOf, useWatcher } from "./useWatcher.ts";

const CODELAB = "/codelab";
// The film's YouTube id. Empty until it's up: then the section shows the photos alone, never a play button that goes nowhere.
const FILM = "9mu7bCJFuko";
// Runs as it is on QNX's shell with today's byodd.
const ALARM = '\nwhile true; do\n  set -- $(cat /dev/phone/1/tilt)\n  [ "${1%.*}" -gt 30 ] &&\n    echo 300 > /dev/phone/1/buzz\n  sleep 0.2\ndone';
const LEFT = [
  ["screen", "8 lines of text from QNX", "screen"],
  ["buttons a to d", "tap, and QNX reads it", "buttons"],
  ["buzzer", "buzzes for up to 2 seconds", "buzz"],
] as const;
const RIGHT = [
  ["LED", "the light on the back", "torch"],
  ["tilt", "which way the phone leans", "tilt"],
  ["speaker", "a tone at any pitch", "sound"],
] as const;

function useStatus() {
  const [s, setS] = useState<SiteStatus>();
  useEffect(() => {
    const get = () => fetch("/api/status").then((r) => r.json()).then(setS, () => setS(undefined));
    get();
    const t = setInterval(get, 2000);
    return () => clearInterval(t);
  }, []);
  return s;
}

// The site's nav, on / and /play. Only a link's name is underlined, never its small line.
// The header sticks to the top: it slides away while you scroll down to read, and back as soon as you scroll up.
function useNavShown() {
  const [state, setState] = useState<"top" | "shown" | "hidden">("top");
  useEffect(() => {
    let last = scrollY;
    const on = () => {
      const y = scrollY, d = y - last;
      if (Math.abs(d) < 6 && y >= 80) return; // ignore a trackpad's jitter (near the top every move counts)
      last = y;
      // see-through only at the very top: once anything is under it (a little scroll, or a zoom that moves the page)
      // it has its background, so its words never sit over the page's
      setState(y <= 0 ? "top" : y < 80 || d < 0 ? "shown" : "hidden");
    };
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  return state;
}

export function Nav({ here }: { here?: "play" | "codelab" }) {
  const shown = useNavShown();
  return (
    <nav className="nav" data-scroll={shown}>
      <a className="brand" href="/"><img src="/favicon.svg" alt="" width="32" height="32" />BYOD</a>
      <a href="/#setup"><span>set it up</span><small>from QNX to your phone</small></a>
      <a href="/play" aria-current={here === "play" ? "page" : undefined}><span>playground</span><small>your phone, live</small></a>
      <a href={CODELAB} aria-current={here === "codelab" ? "page" : undefined}><span>codelab</span><small>hardware 101</small></a>
    </nav>
  );
}

// The footer on every page but the phone's: one row, like Teenage Engineering's.
export function Foot() {
  return (
    <footer className="foot">
      <span>BYOD, MIT licence</span>
      <nav aria-label="about BYOD">
        <a href={CODELAB}>the codelab</a>
      </nav>
      <a className="made" href="https://qnx.devpost.com/">made for the QNX Global Hackathon 2026</a>
      <p className="indep">BYOD is an independent project. It isn't made or endorsed by QNX or BlackBerry. QNX is a trademark of BlackBerry Limited.</p>
    </footer>
  );
}

// Any address that isn't a page (mock C: a datasheet's blank page). The server sends it with a 404.
export function NotFound() {
  useEffect(() => { document.title = "BYOD: no such page"; }, []);
  return (
    <>
      <Nav />
      <main className="blank">
        <h1>this page intentionally left blank.</h1>
        <p className="blank-why">(there's no page at this address)</p>
        <p className="blank-go"><a href="/">back to BYOD</a><a href="/play">open the playground</a></p>
      </main>
      <Foot />
    </>
  );
}

function Callout({ name, what, file, side, on }: { name: string; what: string; file: string; side: "l" | "r"; on: boolean }) {
  return (
    <div className={`callout ${side}${on ? " on" : ""}`}>
      <b>{name}</b>
      <span>{what}</span>
      <code>/dev/phone/1/{file}</code>
    </div>
  );
}

// Photos of a real phone on our QNX, and the film beside them once it's up. Clicking the poster swaps in YouTube's
// player (no YouTube on the page until then).
function Real() {
  const [playing, setPlaying] = useState(false);
  const photos = (
    <>
      <img src="/photos/torch.webp" width="1100" height="1050" loading="lazy" alt="A real phone held up in front of the playground, its torch lit. On screen, the drawn phone shines the same light, labelled /dev/phone/3/torch." />
      <img src="/photos/live.webp" width="1080" height="782" loading="lazy" alt="A thumb pressing a on a real phone that says connected to QNX, you're phone 2, with its a key lit. Beside it on screen, the playground's drawn phone 2 has a lit orange too." />
    </>
  );
  return (
    <section className={FILM ? "real with-film" : "real"} aria-labelledby="real">
      <h2 id="real">see it on <b>a real phone.</b></h2>
      {FILM && (
        <div className="film">
          {playing ? (
            <iframe src={`https://www.youtube-nocookie.com/embed/${FILM}?autoplay=1`} title="The BYOD film" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
          ) : (
            <button onClick={() => setPlaying(true)} aria-label="play the BYOD film">
              <img src={`https://img.youtube.com/vi/${FILM}/maxresdefault.jpg`} alt="" />
              <span className="play" aria-hidden="true"><i /></span>
            </button>
          )}
        </div>
      )}
      <div className="shots">{photos}</div>
    </section>
  );
}

// How BYOD uses QNX, in plain words first (mock D of mocks/qnx-section.html). The grey lines are real output from
// our QNX (docs/proof.md).
const USES: [string, string, string?][] = [
  ["your phone shows up as files", "QNX lets a program act as a device, the way real drivers do. byodd does this for your phone, so reading its tilt is the same as reading any file.", "cat /dev/phone/1/tilt"],
  ["a locked phone is noticed on time", "A QNX timer has byodd check every phone ten times a second, ahead of ordinary programs. A phone that locks is marked gone, so no program reads old numbers.", "phone 2 is gone"],
  ["programs wait without wasting the CPU", "A program can sleep until the phone changes, and QNX wakes it the moment it does."],
  ["only allowed programs can drive a phone", "Switching the LED or the buzzer needs a QNX permission. Anything else that tries is refused.", "Operation not permitted"],
];

function UsesQnx() {
  return (
    <section className="uses" aria-labelledby="uses">
      <h2 id="uses">how BYOD uses <b>QNX</b></h2>
      <p className="lead">BYOD runs on QNX 8.0. Everything on QNX's side is one small program of ours, byodd, and these are the QNX features it's built on.</p>
      <dl>
        {USES.map(([what, how, proof]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{how}{proof && <code>{proof}</code>}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Site() {
  const status = useStatus();
  useEffect(() => { // the browser looks for #setup before React draws it, so go there once the fonts are in
    const id = location.hash.slice(1);
    if (id) document.fonts.ready.then(() => document.getElementById(id)?.scrollIntoView());
  }, []);
  const phones = status?.phones ?? 0;
  const hero = useHeroShell();
  const { state: mine, standin } = useWatcher(); // the QR carries a tag, so this page knows when your phone joins
  const mineAll = mine.stage === "live" ? mine.phones.map((p) => p.phone) : [];
  const newest = mineAll.at(-1);
  const relay = location.origin.replace(/^http/, "ws");
  const why = (
    <section className="why" aria-labelledby="why">
      <h2 id="why">for anyone who wants to build hardware <b>and no microcontroller yet.</b></h2>
      <div>
        <p>Most people's first hardware project is a light that blinks, or a button that makes something happen. For that you need a microcontroller (an Arduino or an ESP32, say). One costs money and takes days to arrive, and then you still have to wire it up. And buying one before you know if you'll even like it is a big first step, so it's easy to keep putting off. But your phone already has a screen, a buzzer, a light, buttons and a tilt sensor, so we built BYOD to let QNX use them. Students, teachers, hobbyists and hackathon teams can start the same day they decide to, with nothing to buy.</p>
        <p>QNX is the operating system BlackBerry makes for machines that mustn't freeze, like cars and medical gear. Since QNX 8.0 it's free for learning and hobby work.</p>
      </div>
    </section>
  );
  const join = (
    <section className="join" aria-live="polite">
      <div>
        <h2><Either second={standin} first="try it on our QNX." then="try it right now." /><br /><span className="byod"><b>B</b>ring <b>Y</b>our <b>O</b>wn <b>D</b>evice.</span></h2>
        {mine.stage === "live" ? (
          <p>Your phone is a microcontroller for our QNX now. Open the playground to watch QNX read it as you tip it and tap a key.</p>
        ) : mine.stage !== "off" ? ( // the usual case, shown while it loads too, so the words never swap
          <p><Either second={standin} first="Point your phone's camera at this code and tap join. Your phone becomes the next microcontroller for the QNX on our PC, and QNX says hello on its screen." then="Point your phone's camera at this code and tap join. Your phone becomes the next microcontroller on this code, and it says hello on its screen." /></p>
        ) : (
          <p>Our QNX runs on our own PC (its licence keeps it off rented cloud servers), and it's offline right now, most likely restarting. Its code shows here by itself the moment it's back. Or set up your own below.</p>
        )}
        <p className={status?.live ? "state live" : "state"}>
          <i key={phones} aria-hidden="true" />
          {status === undefined ? "\u00a0" /* blank until known: no placeholder words that swap */ : status.live ? `QNX 8.0 is live right now, ${phones} ${phones === 1 ? "phone" : "phones"} joined` : status.standin ? `${phones} ${phones === 1 ? "phone" : "phones"} joined right now` : "QNX is offline, probably restarting"}
        </p>
      </div>
      {mine.stage === "live" ? (
        <div className="joined-box">
          <p className="pp-ok"><i aria-hidden="true" />{mineAll.length > 1 ? `connected: phones ${mineAll.join(", ")}.` : `connected. you're phone ${newest}.`}</p>
          <a className="go" href={`/play#${tagOf(mine.url)}`}>{mineAll.length > 1 ? "see your phones live" : "see your phone live"}<code>{standin ? "in the playground" : "in the playground, with QNX"}</code></a>
        </div>
      ) : "url" in mine ? <a className="qr-link" href={touch ? mine.url : undefined}><JoinQR url={mine.url} /></a> : (
        <div className="qr-link qr-wait">{mine.stage === "off" && "no code to scan until QNX is back"}</div> // holds the code's place while it loads, so nothing moves
      )}
      {"url" in mine && <JoinedPopup standin={standin} phone={newest} count={mineAll.length} play={`/play#${tagOf(mine.url)}`} />}
    </section>
  );

  return (
    <>
      <Nav />

      <main>
        <section className="stage" aria-labelledby="hero">
          <h1 id="hero">your phone is the microcontroller.</h1>
          <div className="anatomy">
            <div className="shell-row"><HeroShell hero={hero} /></div>
            <div className="side">{LEFT.map(([n, w, f]) => <Callout key={f} name={n} what={w} file={f} side="l" on={hero.file === f} />)}</div>
            <div className={hero.tipped ? "drawn tipped" : "drawn"}>
              <div key={hero.buzz} className={hero.buzz ? "shake" : undefined}>
                <PhoneDrawing live={!!status?.live} pressed={hero.pressed} screen={hero.screen} tilt={hero.tilt} /> {/* says live only while our QNX is (rule 4) */}
              </div>
            </div>
            <div className="side">{RIGHT.map(([n, w, f]) => <Callout key={f} name={n} what={w} file={f} side="r" on={hero.file === f} />)}</div>
          </div>
        </section>

        {join}
        <Real />
        {why}
        <UsesQnx />

        <section className="setup" aria-labelledby="setup">
          <div>
            <h2 id="setup">set it up</h2>
            <p>You need a PC and a phone. QNX, VirtualBox and BYOD are all free.</p>
          </div>
          <ol>
            <li><b>get QNX 8.0</b><span>Sign up for QNX Everywhere, install QNX SDP 8.0 (QNX's own toolkit) with QNX Software Center, and start a QNX virtual machine. We use VirtualBox, and <a href={CODELAB}>our codelab</a> goes through every step.</span></li>
            <li><b>start BYOD on it</b><span>Build byodd (BYOD's program for QNX) from the repo, copy it onto QNX and run it. byodd joins this site and gets a code.</span><code>byodd {relay}</code></li>
            <li><b>scan its code</b><span>byodd draws a QR code in the QNX shell. Point your phone's camera at it and tap join. Your phone says it's connected, and QNX lists it.</span><code>cat /dev/phone/pair</code></li>
            <li><b>write a program</b><span>Your phone's parts are files now, so any program can use them. Start below.</span></li>
          </ol>
        </section>

        <section className="first" aria-labelledby="first">
          <h2 id="first">your first program<br />is one line</h2>
          <div className="programs">
          <pre><i># tip the phone</i>{"\n"}$ cat /dev/phone/1/tilt{"\n"}<em>12.0 -4.0</em>{"\n"}<i># make it buzz</i>{"\n"}$ echo 300 &gt; /dev/phone/1/buzz</pre>
          <pre><i># a tilt alarm: buzz when it tips past 30 degrees</i>{ALARM}</pre>
          </div>
        </section>
        <section className="specs" aria-labelledby="specs">
          <div>
            <h2 id="specs">specifications</h2>
            <p>It does what a beginner's first microcontroller does, and QNX sees each part as a plain file.</p>
          </div>
          <table>
            <tbody>
              <tr><th>inputs</th><td>tilt, motion (how hard it's pushed or shaken) and four buttons<code>files: tilt, motion, buttons</code></td></tr>
              <tr><th>outputs</th><td>a screen of 8 lines of 32 characters, a buzzer, an LED and a speaker<code>files: screen, buzz, torch, sound</code></td></tr>
              <tr><th>phones</th><td>up to 32 at once, each taking the lowest free number, and a friend's phone can join from the same code<code>/dev/phone/1, /dev/phone/2 and so on</code></td></tr>
              <tr><th>dropouts</th><td>lock the phone, and a second and a half later its files answer "Host is down", so a program never reads old numbers. Its status file says live or gone<code>EHOSTDOWN, status</code></td></tr>
              <tr><th>works on</th><td>Android Chrome does all of it. A web page on an iPhone can't vibrate or reach the LED, so Safari plays the buzz as a short tone and lights the whole screen for the LED</td></tr>
              <tr><th>price</th><td>the phone in your pocket</td></tr>
            </tbody>
          </table>
        </section>

      </main>

      <Foot />
    </>
  );
}
