// Opens every tool page, runs every action with the built-in example, and reports anything odd.
// usage: node every.mjs BASE [width]
import { base, browser, end, ok, root } from "./open.mjs";
import { readFileSync } from "node:fs";

const width = +(process.argv[3] || 1280);
const tools = JSON.parse(readFileSync(root + "catalog/tools.json", "utf8"));
// Their example suits the first button, so these ones rightly complain about it.
const NEEDS_OTHER_INPUT = new Set([
	"base32-codec action 1",
	"base64-image action 0",
	"base64-string action 1",
	"certificate-decoder action 0",
	"env-json-converter action 1",
	"json-lines-converter action 1",
	"jwt-debugger action 0",
	"uuid-ulid action 3",
]);
const queue = [...tools];
const odd = [];
let done = 0,
	runs = 0,
	skip = 0;
async function worker() {
	const c = await browser.newContext({ viewport: { width, height: 900 } });
	const p = await c.newPage();
	let errs = [];
	p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
	p.on("pageerror", (e) => errs.push("PAGE " + e.message));
	p.setDefaultTimeout(5000);
	for (let t; (t = queue.shift()); ) {
		errs = [];
		const bad = (m) => odd.push(`${t.id}: ${m}`);
		try {
			const r = await p.goto(`${base}/tools/${t.id}`);
			if (r.status() !== 200) {
				skip++;
				continue;
			}
			await p.waitForFunction(() => document.querySelector("[data-bw-island=tool]").dataset.bwHydrated === "1");
			const live = await p.evaluate(() => !!document.querySelector("form[data-tool]").dataset.live);
			const n = await p.locator("form[data-tool] button[name=_a]").count();
			if (!live && !n) bad("no action and not live");
			const check = async (what) => {
				runs++;
				await p.waitForFunction(() => !document.querySelector("#main .result .empty"), null, { timeout: 4000 }).catch(() => {});
				const s = await p.evaluate(() => {
					const r = document.querySelector("#main .result");
					return {
						text: r.innerText.trim(),
						empty: !!r.querySelector(".empty"),
						alert: r.querySelector("[role=alert]")?.innerText,
						rich: !!r.querySelector("img,iframe"),
						wide: document.documentElement.scrollWidth - innerWidth,
					};
				});
				if (s.empty) bad(`${what}: nothing happened`);
				else if (s.alert && !NEEDS_OTHER_INPUT.has(`${t.id} ${what}`)) bad(`${what}: error "${s.alert}"`);
				else if (!s.text && !s.rich) bad(`${what}: empty result`);
				if (s.wide > 0) bad(`${what}: page overflows by ${s.wide}px`);
			};
			if (live) await check("live");
			for (let i = 0; i < n; i++) {
				await p.evaluate(() => {
					document.querySelector("#main .result").innerHTML = '<div class="block empty"></div>';
				});
				await p.locator("form[data-tool] button[name=_a]").nth(i).click();
				await check("action " + i);
			}
			if (errs.length) bad("console: " + errs[0]);
			done++;
		} catch (e) {
			bad("EXC " + e.message.split("\n")[0]);
		}
	}
	await c.close();
}
await Promise.all(Array.from({ length: 8 }, worker));
ok(`${done} tools, ${runs} runs`, !odd.length && !skip, odd.sort().join("\n") + ` ${skip} tools without a page`);
await end();
