// What check-claims.ts compares the README's numbers against: one function per claim name, returning the real number.
// Keep each one to a line or two that reads the code, not a second copy of the number.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;
const num = (re: RegExp) => Number(readFileSync("qnx/byodd.c", "utf8").match(re)?.[1]);

export default {
  files: ["README.md"], // every file with <!--claim:...--> numbers in it
  claims: {
    // how many npm scripts package.json has (a working example; swap it for your own)
    scripts: () => Object.keys(JSON.parse(readFileSync("package.json", "utf8")).scripts ?? {}).length,
    // byodd's numbers, read from qnx/byodd.c
    check_ms: () => num(/#define CHECK_MS (\d+)/),
    timeout_s: () => num(/timeout_ms = (\d+);/) / 1000,
    priority: () => num(/prio = (\d+);/),
    // the checks in the QNX self-check, one check() call each
    selftest_checks: () => count(readFileSync("qnx/selftest.c", "utf8"), /^\s+check\(/gm),
    // files in a folder:          pages: () => readdirSync("src/pages").length,
    // matches in a source file:   endpoints: () => count(readFileSync("api/ai.js", "utf8"), /export async function/g),
    // passing tests (Vitest):     tests: () => JSON.parse(execFileSync("npx", ["vitest", "run", "--reporter=json"], { encoding: "utf8", shell: true })).numPassedTests,
  },
};
