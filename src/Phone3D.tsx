// The playground's phone in 3D: the site's drawing as the front, a back with a camera, and some thickness, turned
// to match the real phone's orientation (alpha, beta, gamma from the phone page). CSS 3D only, no library.
// We look at it slightly from above (.p3-view), the way you look at a phone in your hand or on a desk, so a phone
// lying flat shows its screen instead of a sliver of edge.
import type { ReactNode } from "react";

export type Orientation = { alpha: number; beta: number; gamma: number };

const rad = Math.PI / 180;
const SLABS = 16; // layers that fill the rounded corners (enough that their steps don't show); four flat sides make the straight edges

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

// torch: the light on the back is lit, with its beam.
export function Phone3D({ o, torch, children }: { o?: Orientation; torch?: boolean; children: ReactNode }) {
  return (
    <div className="p3">
      <div className="p3-view">
        <div className={torch ? "p3-body lit" : "p3-body"} style={{ transform: o ? orientationMatrix(o) : undefined }}>
          <div className="p3-face">{children}</div>
          {Array.from({ length: SLABS - 1 }, (_, i) => (
            <div key={i} className="p3-slab" style={{ transform: `translateZ(calc(var(--thick) * ${(i + 1) / SLABS - 0.5}))` }} />
          ))}
          {["l", "r", "t", "b"].map((side) => <div key={side} className={`p3-side ${side}`} />)}
          <div className="p3-back"><i /><b /><s /><s /></div>
        </div>
      </div>
    </div>
  );
}
