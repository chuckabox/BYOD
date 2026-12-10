// Placeholder UI: one prompt, one reply. Replace it with the real app during the event.
import { useEffect, useState, type FormEvent } from "react";
import { offlineReply } from "./offline.ts";

export function App() {
  const [online, setOnline] = useState<boolean | null>(null);
  const [prompt, setPrompt] = useState("");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/ai").then((r) => r.json()).then((s) => setOnline(!!s.online)).catch(() => setOnline(false));
  }, []);

  async function ask(e: FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setBusy(true);
    try {
      const r = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt }) });
      const data = await r.json();
      setReply(r.ok ? data.reply : r.status === 503 ? offlineReply(prompt) : data.error);
    } catch {
      setReply(offlineReply(prompt));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>App name</h1>
      <p className="status">{online === null ? "Checking the AI..." : online ? "AI online" : "Offline mode"}</p>
      <form onSubmit={ask} style={{ display: "grid", gap: "0.5rem" }}>
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ask something" aria-label="Prompt" />
        <button disabled={busy}>{busy ? "Thinking..." : "Ask"}</button>
      </form>
      {reply && <p className="reply" aria-live="polite">{reply}</p>}
    </main>
  );
}
