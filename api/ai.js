// Vercel's function for /api/ai: the shared handler in server/ai.js. Set ANTHROPIC_API_KEY in the project's env vars.
export { handle as GET, handle as POST } from "../server/ai.js";
