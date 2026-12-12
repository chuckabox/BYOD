// The site's drawing of a phone running the BYOD page (DESIGN.md, "The surfaces"). An illustration, except on the demo phone, where its keys press.
import type { PointerEvent } from "react";
const F = "Chivo, sans-serif";
const KEYS = [["a", 42, 420], ["b", 210, 420], ["c", 42, 530], ["d", 210, 530]] as const;

const SAMPLE = ["hello from QNX", "tilt to steer the", "cursor, tap a to", "fire"];

// screen: lines QNX wrote (empty shows the waiting line); tilt: the footer's numbers; torch: the page's torch row;
// phone: the number in its top bar (name: other words there, like "demo"); onKey: makes a to d pressable (the
// playground's demo phone).
export function PhoneDrawing({ pressed = "", screen = SAMPLE, tilt = "12 -4", torch = false, phone = "1", name, live = true, onKey }: {
  live?: boolean; pressed?: string; screen?: string[]; tilt?: string; torch?: boolean; phone?: string; name?: string; onKey?: (key: string, down: boolean) => void;
}) {
  return (
    <svg viewBox="0 0 400 820" role="img" aria-label="A phone running the BYOD page: a screen of text from QNX and four buttons, a to d">
      <defs>
        <filter id="pd-soft" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur stdDeviation="6" /><feOffset dy="6" /></filter>
        <linearGradient id="pd-body" x1="0" x2="1">
          <stop offset="0" stopColor="#3a3c41" /><stop offset=".08" stopColor="#202125" /><stop offset=".92" stopColor="#1b1c1f" /><stop offset="1" stopColor="#36383c" />
        </linearGradient>
        <linearGradient id="pd-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".18" /><stop offset=".4" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      <rect x="395" y="190" width="6" height="70" rx="3" fill="#2a2b2f" />
      <rect x="395" y="290" width="6" height="120" rx="3" fill="#2a2b2f" />
      <rect x="2" y="2" width="394" height="816" rx="64" fill="url(#pd-body)" />
      <rect x="2.5" y="2.5" width="393" height="815" rx="63.5" fill="none" stroke="#55575d" strokeWidth="1.5" />
      <rect x="16" y="16" width="366" height="788" rx="50" fill="#d5d7d8" />
      <circle cx="199" cy="44" r="9" fill="#050506" />
      <text x="42" y="104" fontFamily={F} fontWeight="700" fontSize="24" fill="#161718">BYOD</text>
      <text x="122" y="104" fontFamily={F} fontSize="20" fill="#4b4e52">{name ?? `phone ${phone}`}</text>
      {live && <><circle cx="318" cy="97" r="7" fill="#ff5a1f" />
      <text x="332" y="104" fontFamily={F} fontWeight="700" fontSize="18" fill="#161718">live</text></>}
      <line x1="42" y1="124" x2="358" y2="124" stroke="#8e9195" />
      <text x="42" y="158" fontFamily={F} fontSize="17" fill="#4b4e52">screen</text>
      <rect x="42" y="172" width="316" height="196" rx="10" fill="#f3f3f1" />
      <text fontFamily="Chivo Mono, monospace" fontSize="20" fill={screen.length ? "#161718" : "#66696e"}>
        {(screen.length ? screen : ["nothing from QNX yet"]).map((l, i) => <tspan key={i} x="60" y={212 + i * 30}>{l}</tspan>)}
      </text>
      <text x="42" y="408" fontFamily={F} fontSize="17" fill="#4b4e52">buttons</text>
      {KEYS.map(([l, x, y]) => {
        const on = pressed === l;
        const dy = on ? 2 : 0;
        return (
          <g key={l} {...onKey && {
            style: { cursor: "pointer" },
            onPointerDown: (e: PointerEvent) => { e.stopPropagation(); onKey(l.toUpperCase(), true); },
            onPointerUp: () => onKey(l.toUpperCase(), false),
            onPointerLeave: () => on && onKey(l.toUpperCase(), false),
          }}>
            <rect x={x} y={y + dy} width="148" height="96" rx="20" fill="#000" opacity=".1" filter="url(#pd-soft)" />
            <rect x={x} y={y + dy} width="148" height="96" rx="20" fill={on ? "#ff5a1f" : "#eeeeec"} />
            <text x={x + 74} y={y + dy + 64} textAnchor="middle" fontFamily={F} fontWeight="500" fontSize="50" fill="#161718">{l}</text>
          </g>
        );
      })}
      <text x="42" y="660" fontFamily={F} fontSize="17" fill="#4b4e52">torch</text>
      <rect x="42" y="672" width="316" height="38" rx="10" fill={torch ? "#ff5a1f" : "#f3f3f1"} />
      <text x="58" y="697" fontFamily={F} fontWeight="600" fontSize="17" fill="#161718">{torch ? "on, the light on the back" : "off"}</text>
      <line x1="42" y1="726" x2="358" y2="726" stroke="#8e9195" />
      <text x="42" y="754" fontFamily={F} fontSize="17" fill="#4b4e52">tilt {tilt}</text>
      <text x="358" y="754" textAnchor="end" fontFamily={F} fontSize="17" fill="#4b4e52">keep this page open</text>
      <rect x="150" y="780" width="100" height="5" rx="2.5" fill="#161718" />
      <rect x="16" y="16" width="366" height="788" rx="50" fill="url(#pd-glass)" pointerEvents="none" />
    </svg>
  );
}
