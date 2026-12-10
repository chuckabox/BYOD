// The AI endpoint, /api/ai. A web-standard (Request) => Response handler, so the same file runs on Vercel
// (api/ai.js), Netlify (netlify/functions/ai.js), Render or any Node host (server.js) and in `npm run dev`.
// The API key only ever lives here, on the server. Without one the endpoint says it's offline and the page
// falls back to its offline reply, so judges can always try the app.
//   GET  /api/ai            -> { online, model }
//   POST /api/ai { prompt } -> { reply } | { error }
// Plain JS on purpose: Vercel ships .ts files in /api uncompiled, and this avoids a bundle step.
import Anthropic from "@anthropic-ai/sdk";

const MODEL = process.env.AI_MODEL || "claude-opus-5-5";
// Server-side fallback on a refusal, for the models that support it (see the Claude API docs: refusals and fallback).
const FALLBACK = /^claude-(opus-5|fable-5|sonnet-5-5)/.test(MODEL);
const SYSTEM = "You are a helpful assistant inside a hackathon demo. Answer in a few short sentences.";

// Best-effort limits so a public demo can't drain the key: 20 requests per IP an hour, and a daily cap.
// ponytail: in-memory, so each serverless instance counts on its own; use a KV store if abuse becomes real.
const hits = new Map();
let day = "";
let today = 0;

export async function handle(req) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (req.method === "GET") return Response.json({ online: !!key, model: MODEL });
  if (req.method !== "POST") return Response.json({ error: "Use GET or POST." }, { status: 405 });
  if (!key) return Response.json({ error: "Offline: no ANTHROPIC_API_KEY on the server." }, { status: 503 });

  const body = await req.json().catch(() => null);
  const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > 2000) return Response.json({ error: "Send a prompt under 2000 characters." }, { status: 400 });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= 20) return Response.json({ error: "That's 20 requests this hour. Try again later." }, { status: 429 });
  hits.set(ip, [...recent, now]);
  const d = new Date().toISOString().slice(0, 10);
  if (d !== day) [day, today] = [d, 0];
  if (++today > Number(process.env.AI_DAILY_CAP || 500)) return Response.json({ error: "Today's requests are used up." }, { status: 429 });

  try {
    const client = new Anthropic({ apiKey: key });
    const msg = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      output_config: { effort: "low" }, // short demo answers: low effort keeps replies fast
      ...(FALLBACK ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
      messages: [{ role: "user", content: prompt }],
    });
    if (msg.stop_reason === "refusal") return Response.json({ reply: "Sorry, I can't help with that one." });
    const reply = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
    return Response.json({ reply });
  } catch (e) {
    const status = e instanceof Anthropic.APIError && e.status ? e.status : 500;
    console.error("ai:", status, e instanceof Error ? e.message : e);
    return Response.json({ error: `The AI didn't answer (${status}).` }, { status: 502 });
  }
}
