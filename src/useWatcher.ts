// The playground's link to the relay (role=watch, src/protocol.ts): a join link with a private tag, and
// everything about the phones that joined through it (any number: a friend can scan the same code and add theirs).
// Used by /play and by the landing page's QR, which hands its tag to /play so the same phones carry on there.
import { useEffect, useRef, useState } from "react";
import type { Ask, Drop, Prog, ToWatcher } from "./protocol.ts";
import type { Orientation } from "./Phone3D.tsx";

export const QUIET_MS = 2000; // no word from a phone for this long: say so, never show its old numbers as current
export type Live = {
  phone: string;
  o?: Orientation;
  tilt?: string;
  held: Set<string>;
  screen: string[];
  buzz?: { ms: number; at: number };
  torch: boolean;
  sound?: { hz: number; ms: number; at: number };
  seen: number;
  shake: number;
  running: Prog | ""; // the codelab program QNX runs for it now
};
export type State =
  | { stage: "finding" | "off" }
  | { stage: "waiting" | "left"; url: string }
  | { stage: "live"; url: string; phones: Live[] }; // in the order they joined

const fresh = (phone: string): Live => ({ phone, held: new Set(), screen: [], torch: false, seen: Date.now(), shake: 0, running: "" });

// tag: carry on with a tag from the landing page (/play#TAG); the relay keeps one for a minute after its page closes.
export function useWatcher(tag?: string) {
  const [state, setState] = useState<State>({ stage: "finding" });
  const [standin, setStandin] = useState(false); // our web server's backup answers, not QNX: pages drop their QNX and live claims
  const ws = useRef<WebSocket>(null);
  const alpha0 = useRef(new Map<string, number>()); // each phone starts facing us, whichever way it pointed

  useEffect(() => {
    let retry: ReturnType<typeof setTimeout>, off: ReturnType<typeof setTimeout> | undefined, quick = 0;
    let url = "";
    let mine = tag; // after a drop, ask for the same tag back: its QR stays the same and its phones find it again
    let done = false;
    const connect = () => {
      const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?role=watch${mine ? `&tag=${mine}` : ""}`);
      ws.current = socket;
      socket.onmessage = (e) => {
        const m = JSON.parse(e.data) as ToWatcher;
        if (m.t === "watch") setStandin(!!m.standin);
        setState((s) => {
          if (m.t === "watch") { clearTimeout(off); off = undefined; quick = 0; mine = tagOf((url = m.url)); return { stage: "waiting", url }; }
          if (m.t === "status") return s; // "gone": the socket closes next, and onclose decides when to say offline
          const phones = s.stage === "live" ? s.phones : [];
          if (m.t === "joined") {
            alpha0.current.delete(m.phone);
            return { stage: "live", url, phones: [...phones.filter((p) => p.phone !== m.phone), fresh(m.phone)] };
          }
          const at = phones.findIndex((p) => "phone" in m && p.phone === m.phone);
          if (at < 0) return s;
          if (m.t === "left") {
            const rest = phones.filter((_, i) => i !== at);
            return rest.length ? { stage: "live", url, phones: rest } : { stage: "left", url };
          }
          const live = { ...phones[at], seen: Date.now() };
          if (m.t === "motion") {
            // The whole turn, so a phone spun or rolled over a full circle is drawn smoothly: beta and gamma alone jump
            // when a phone rolls past its side (the browser hands the rest of the turn to alpha). alpha is the compass
            // heading, counted from where the phone pointed when it joined, so it starts facing us.
            const a0 = alpha0.current.get(m.phone) ?? m.alpha;
            alpha0.current.set(m.phone, a0);
            live.o = { alpha: m.alpha - a0, beta: m.beta, gamma: m.gamma };
            live.tilt = `${m.beta.toFixed(1)} ${m.gamma.toFixed(1)}`;
          } else if (m.t === "button") {
            live.held = new Set(live.held);
            if (m.down) live.held.add(m.id.toLowerCase());
            else live.held.delete(m.id.toLowerCase());
          } else if (m.t === "screen") {
            live.screen = m.text.split("\n").slice(0, 8).map((l) => l.slice(0, 32));
          } else if (m.t === "buzz") {
            live.buzz = { ms: m.ms, at: Date.now() };
            live.shake++;
          } else if (m.t === "torch") {
            live.torch = m.on;
          } else if (m.t === "sound") {
            live.sound = { hz: m.hz, ms: m.ms, at: Date.now() };
          } else if (m.t === "running") {
            live.running = m.prog;
          }
          return { stage: "live", url, phones: phones.map((p, i) => (i === at ? live : p)) };
        });
      };
      // A handover (our QNX taking over from the web server's backup, or the other way) is back within a second, so
      // the page tries again at once and says "offline" only if that fails: no flash of the offline view.
      socket.onclose = () => {
        if (done) return;
        off ??= setTimeout(() => setState({ stage: "off" }), 8000);
        retry = setTimeout(connect, quick++ < 8 ? 1000 : 5000); // every second at first, then every 5 s

      };
    };
    connect();
    return () => { done = true; clearTimeout(retry); clearTimeout(off); ws.current?.close(); };
  }, []);

  const ask = (phone: string, what: Ask["what"], text?: string) => {
    const m: Ask = { t: "ask", phone, what, ...(text && { text }) };
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m));
  };
  const drop = (phone: string) => {
    const m: Drop = { t: "drop", phone };
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m));
  };
  return { state, ask, drop, standin };
}

export const tagOf = (url: string) => url.split("/").pop() ?? "";
