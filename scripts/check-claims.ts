// Checks every number the README states against the real code, so a stale count never reaches a reader.
// In the README a claim looks like: we have <!--claim:pages-->4<!--/claim--> pages. It renders as plain "4".
// The real numbers come from claims.config.ts (next to package.json): one small function per claim name.
//   node scripts/check-claims.ts   (this file in scripts/, claims.config.ts at the root; Node 24, "type": "module")
// Exits 1 if any claim is out of date. It's `npm test`, and it stays in the public copy, so anyone can rerun it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

type Config = { files?: string[]; claims: Record<string, () => number | Promise<number>> };
const { default: config } = (await import(pathToFileURL(join(process.cwd(), "claims.config.ts")).href)) as { default: Config };

let bad = 0;
let found = 0;
for (const file of config.files ?? ["README.md"]) {
  const text = readFileSync(file, "utf8");
  for (const [, key, stated] of text.matchAll(/<!--claim:(\w+)-->([\d.,]+)<!--\/claim-->/g)) {
    found++;
    const count = config.claims[key];
    const real = count ? await count() : undefined;
    const ok = real === Number(stated.replaceAll(",", ""));
    if (!ok) bad++;
    console.log(`${ok ? "✓" : "✕"} ${file} ${key.padEnd(12)} says ${stated.padStart(5)}, real: ${real ?? "no such claim in claims.config.ts"}`);
  }
}
if (!found) {
  // Nothing to check yet (a fresh README) isn't a failure. /preflight checks every number in the README is marked.
  console.log("No claims yet. Mark a number like <!--claim:name-->12<!--/claim-->");
  process.exit(0);
}
console.log(bad ? `\n${bad} claim(s) out of date.` : `\nAll ${found} claims match.`);
process.exit(bad ? 1 : 0);
