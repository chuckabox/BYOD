// The pop-up when your phone joins from the landing page's QR: your
// phone drawn as QNX just set it ("connected to QNX, you're phone N"), and the way on to the playground. Opens once
// per join. A native dialog, so Esc, focus and the backdrop come with it.
import { useEffect, useRef } from "react";
import { PhoneDrawing } from "./PhoneDrawing.tsx";

// count: phones on this code so far. A second one (a friend scanned the same QR) is a second board for the same QNX.
export function JoinedPopup({ phone, count, play, standin }: { phone?: string; count: number; play: string; standin?: boolean }) {
  const qnx = standin ? "this code" : "our QNX"; // with our web server's backup answering: no QNX claim
  const ref = useRef<HTMLDialogElement>(null);
  const shown = useRef<string>(undefined);

  useEffect(() => {
    if (!phone || shown.current === phone) return;
    shown.current = phone;
    ref.current?.showModal();
  }, [phone]);

  const close = () => ref.current?.close();
  return (
    <dialog ref={ref} className="joined-pop" aria-labelledby="joined-pop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="jp-in">
        <div className="jp-phone" aria-hidden="true">
          <PhoneDrawing phone={phone} screen={standin ? ["connected", `you're phone ${phone}`] : ["connected to QNX", `you're phone ${phone}`]} tilt="0 0" />
        </div>
        <div>
          <span className="jp-tag">joined</span>
          <h2 id="joined-pop">you're phone {phone}.</h2>
          {count > 1 ? (
            <p>Another phone on the same code, so {qnx} has {count} microcontrollers from you now (that's how you'd build with two or more). The playground shows them all, and the one you pick is drawn big.</p>
          ) : (
            <p>{standin ? "That's your phone, connected now. The playground shows it: tip your phone and its drawing tips too, tap a key and it lights up." : "That's your phone, on our QNX now. The playground shows it live: tip your phone and its drawing tips too, tap a key and QNX reads it."}</p>
          )}
          <div className="jp-do">
            <a className="jp-go" href={play}>open the playground<code>{standin ? (count > 1 ? "see your phones move" : "see your phone move") : count > 1 ? "see your phones move, live on QNX" : "see your phone move, live on QNX"}</code></a>
            <button className="jp-stay" onClick={close}>stay on this page</button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
