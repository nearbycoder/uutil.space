// Shared by the browser checks. Each one is run as `node tests/browser/NAME.mjs [BASE]` against a
// running site and ends with exit code 1 when something is wrong.
// Setup: npm install --prefix tests/browser --no-save playwright-core@1.66.1, then
//        node tests/browser/node_modules/playwright-core/cli.js install chromium-headless-shell
import { chromium } from "playwright-core";

export const base = process.argv[2] || "http://127.0.0.1:3000";
export const root = new URL("../..", import.meta.url).pathname;
export const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});

let bad = 0;
export function ok(name, passed, detail = "") {
	if (!passed) bad++;
	console.log(passed ? "ok  " : "FAIL", name, passed ? "" : detail);
}
export async function end() {
	await browser.close();
	console.log(`${bad} failed`);
	process.exit(bad ? 1 : 0);
}
