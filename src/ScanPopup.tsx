// The playground's first word when it opens: scan this code and your phone becomes a board for our QNX. Opens once
// per visit, as soon as QNX hands out its code, and closes by itself when a phone joins. Not shown when a phone is
// already on its way from the landing page. A native dialog, so Esc, focus and the backdrop come with it.
import { useEffect, useRef } from "react";
import { JoinQR, touch } from "./JoinQR.tsx";

export function ScanPopup({ url, joined, onDemo, standin }: { url?: string; joined: boolean; onDemo: () => void; standin?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const shown = useRef(false);

  useEffect(() => {
    if (joined) ref.current?.close();
    else if (url && !shown.current && !location.hash) {
      shown.current = true;
      ref.current?.showModal();
    }
  }, [url, joined]);

  const close = () => ref.current?.close();
  return (
    <dialog ref={ref} className="joined-pop scan-pop" aria-labelledby="scan-pop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="jp-in">
        <a className="sp-qr" href={touch ? url : undefined} aria-label={touch ? "join with this phone" : undefined}>{url && <JoinQR url={url} />}</a>
        <div>
          <span className="jp-tag sp-tag">start here</span>
          <h2 id="scan-pop">make your phone a microcontroller for QNX</h2>
          <p>Scan this code with your phone's camera and tap join. Then tip it and tap a to d, and {standin ? "it shows up right here" : "our QNX reads it right here"}. A friend can scan it too and join as a second one.</p>
          <p className="sp-touch">On a phone now? Tap the code to join with this one.</p>
          <div className="jp-do">
            <button className="jp-go" onClick={close}>I've scanned it<code>your phone shows up here when it joins</code></button>
            <button className="jp-stay" onClick={() => { onDemo(); close(); }}>no phone handy? use the demo</button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
