// The playground's phone in 3D: the site's drawing as the front, a back with a camera and a torch light, and a rim,
// turned to match the real phone's orientation (alpha, beta, gamma from the phone page). CSS 3D only, no library.
// We look at it slightly from above (.p3-view), the way you look at a phone in your hand or on a desk, so a phone
// lying flat shows its screen instead of a sliver of edge.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export type Orientation = { alpha: number; beta: number; gamma: number };

const rad = Math.PI / 180;

// The browser's orientation is a rotation Rz(alpha) Rx(beta) Ry(gamma) from the phone to the earth (east, north,
// up). We look at it like someone facing the phone held upright: earth up is screen up, and the phone's screen
// faces us. C turns earth axes into CSS ones (x right, y down, z toward us); D turns the drawing's y-down into the
// phone's y-up. Held upright (beta 90, alpha 0) the result is no turn at all.
export function orientationMatrix({ alpha, beta, gamma }: Orientation) {
  const [ca, sa, cb, sb, cg, sg] = [alpha, beta, gamma].flatMap((d) => [Math.cos(d * rad), Math.sin(d * rad)]);
  const R = [
    [ca * cg - sa * sb * sg, -sa * cb, ca * sg + sa * sb * cg],
    [sa * cg + ca * sb * sg, ca * cb, sa * sg - ca * sb * cg],
    [-cb * sg, sb, cb * cg],
  ];
  const M = [R[0], R[2].map((v) => -v), R[1].map((v) => -v)].map((row) => [row[0], -row[1], row[2]]); // C * R * D
  return `matrix3d(${[0, 1, 2].flatMap((c) => [M[0][c], M[1][c], M[2][c], 0]).map((v) => v.toFixed(4)).join(",")},0,0,0,1)`;
}

const ARC = 24; // strips per rounded corner: enough that the curve reads as round even close up (8 showed flat facets)

// The rim: thin strips standing on the phone's outline (a rectangle w x h with round corners of radius r), each
// turned to face outwards, so the edge is one closed band at any angle. Shaded by which way it faces, lit from the
// top left. Sizes in px, measured from the phone as drawn.
function rim(w: number, h: number) {
  const r = w * 0.16, pts: [number, number][] = [];
  const corner = (cx: number, cy: number, from: number) => {
    for (let i = 0; i <= ARC; i++) {
      const a = (from + (90 * i) / ARC) * rad;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  corner(w - r, r, -90); corner(w - r, h - r, 0); corner(r, h - r, 90); corner(r, r, 180); // clockwise, from the top
  return pts.map(([x0, y0], i) => {
    const [x1, y1] = pts[(i + 1) % pts.length];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const turn = Math.atan2(y1 - y0, x1 - x0);
    const light = Math.round(17 + 7 * Math.max(0, -Math.sin(turn - Math.PI / 4))); // facing up and left is lighter
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, len: len + 3, turn: turn / rad, light }; // +3: strips overlap, so no hairline gaps between them
  }).filter((s) => s.len > 1.5); // the corner's own end point repeats the next start
}

// torch: the light on the back is lit, with its beam.
export function Phone3D({ o, torch, children }: { o?: Orientation; torch?: boolean; children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = body.current!;
    const ro = new ResizeObserver(() => setW(el.offsetWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const thick = w * 0.085;
  return (
    <div className="p3">
      <div className="p3-view">
        <div ref={body} className={torch ? "p3-body lit" : "p3-body"}
          style={{ transform: o ? orientationMatrix(o) : undefined, ["--thick" as string]: `${thick}px` }}>
          <div className="p3-face">{children}</div>
          {w > 0 && rim(w, (w * 820) / 400).map((s, i) => (
            <i key={i} className="p3-rim" style={{
              left: s.x - s.len / 2, top: s.y - thick / 2 - 0.5, width: s.len, height: thick + 1, background: `hsl(225 6% ${s.light}%)`,
              transform: `rotateZ(${s.turn.toFixed(2)}deg) rotateX(90deg)`,
            }} />
          ))}
          <div className="p3-back"><i /><b /><s /><s /></div>
        </div>
      </div>
    </div>
  );
}
