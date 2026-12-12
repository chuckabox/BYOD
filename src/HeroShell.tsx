// The hero's example QNX shell: types the commands a beginner would, and the drawn phone reacts to each.
// An illustration on a loop, labelled as an example, so it's never taken for a live QNX.
import { useEffect, useState } from "react";

type Step = { cmd: string; file: string; out?: string };
const STEPS: Step[] = [
  { cmd: 'echo "hello from QNX" > /dev/phone/1/screen', file: "screen" },
  { cmd: "echo 300 > /dev/phone/1/buzz", file: "buzz" },
  { cmd: "cat /dev/phone/1/tilt", file: "tilt", out: "31 -6" },
  { cmd: "cat /dev/phone/1/buttons", file: "buttons", out: "a down" },
];
const TYPE_MS = 30; // per character
const KEEP = 4; // shell lines kept on screen

export type Hero = {
  lines: { text: string; out?: boolean }[]; // what the shell shows
  typing: boolean;
  file?: string; // the callout to light
  screen: string[];
  buzz: number; // bumps on each buzz, to restart the shake
  tilt: string;
  tipped: boolean;
  pressed: string;
};

const START: Hero = { lines: [], typing: false, screen: [], buzz: 0, tilt: "0 0", tipped: false, pressed: "" };

export function useHeroShell(): Hero {
  const [h, setH] = useState<Hero>(START);
  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let stop = false;
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    const push = (lines: Hero["lines"], line: Hero["lines"][number]) => [...lines, line].slice(-KEEP);
    (async () => {
      await wait(500);
      for (;;) { // no reset between rounds: the next command just scrolls the last one up, like a real shell
        for (const s of STEPS) {
          if (stop) return;
          // type the command, a character at a time (all at once with reduced motion)
          setH((p) => ({ ...p, file: s.file, typing: true, lines: push(p.lines, { text: "" }) }));
          for (let i = 1; i <= s.cmd.length && !still; i++) {
            if (stop) return;
            setH((p) => ({ ...p, lines: [...p.lines.slice(0, -1), { text: s.cmd.slice(0, i) }] }));
            await wait(TYPE_MS);
          }
          setH((p) => ({ ...p, typing: false, lines: [...p.lines.slice(0, -1), { text: s.cmd }] }));
          await wait(250);
          // the phone answers
          if (s.file === "screen") setH((p) => ({ ...p, screen: ["hello from QNX"] }));
          if (s.file === "buzz") setH((p) => ({ ...p, buzz: p.buzz + 1 }));
          if (s.file === "tilt") {
            setH((p) => ({ ...p, tipped: true, tilt: s.out! }));
            await wait(450); // the tip lands before the number prints
          }
          if (s.file === "buttons") setH((p) => ({ ...p, pressed: "a" }));
          if (s.out) setH((p) => ({ ...p, lines: push(p.lines, { text: s.out!, out: true }) }));
          await wait(1000);
          setH((p) => ({ ...p, pressed: "", tipped: false }));
          await wait(250);
        }
      }
    })();
    return () => { stop = true; };
  }, []);
  return h;
}

export function HeroShell({ hero }: { hero: Hero }) {
  return (
    <div className="shell" aria-label="An example QNX shell, on a loop" role="img">
      <p className="shell-name">an example QNX shell</p>
      <pre>
        {hero.lines.map((l, i) => (
          <span key={i} className={l.out ? "out" : undefined}>
            {l.out ? l.text : `$ ${l.text}`}
            {hero.typing && i === hero.lines.length - 1 && <i className="caret" />}
            {"\n"}
          </span>
        ))}
      </pre>
    </div>
  );
}
