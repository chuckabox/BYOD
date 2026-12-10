// Netlify's function for /api/ai: the shared handler in server/ai.js. Set ANTHROPIC_API_KEY in the site's env vars.
export { handle as default } from "../../server/ai.js";
export const config = { path: "/api/ai" };
