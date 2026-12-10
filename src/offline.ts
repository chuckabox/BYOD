// What the page says when the AI can't answer (no key on the server, no internet, or limits hit), so the demo
// never dead-ends. Make it show off the app the way a real answer would.
export const offlineReply = (prompt: string) => `Offline mode (no AI connected). You asked: "${prompt.slice(0, 80)}"`;
