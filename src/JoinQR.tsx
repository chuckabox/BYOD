// The demo board's join link as a QR code, drawn with Nayuki's QR Code generator (MIT, src/qrcodegen.ts).
// In capitals the link fits a smaller code; the phone page accepts /J/ as well as /j/.
import { qrcodegen } from "./qrcodegen.ts";

export function JoinQR({ url }: { url: string }) {
  const qr = qrcodegen.QrCode.encodeText(url.toUpperCase(), qrcodegen.QrCode.Ecc.LOW);
  let d = "";
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.getModule(x, y)) d += `M${x},${y}h1v1h-1z`;
  return (
    <svg className="qr" viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} role="img" aria-label={`A QR code for ${url}`} shapeRendering="crispEdges">
      <rect x="-2" y="-2" width={qr.size + 4} height={qr.size + 4} fill="#fff" />
      <path d={d} fill="#161718" />
    </svg>
  );
}

// A touch screen: the join code is a link there, since a phone can join by tapping it. With a mouse it isn't, so a
// click never opens the phone page on a computer.
export const touch = matchMedia("(pointer: coarse)").matches;
