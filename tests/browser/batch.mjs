// The batch page against results recorded from the TypeScript version (fixtures/batch.json).
import { base, browser, end, ok, root } from "./open.mjs";
import { readFileSync } from "node:fs";
const c = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 1000 } });
const p = await c.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(e.message));
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
const want = JSON.parse(readFileSync(root + "tests/browser/fixtures/batch.json"));
await p.goto(base + "/batch");
await p.waitForTimeout(400);
ok("starts with a hint", /Choose or drop/.test(await p.locator("#main .result").innerText()));
const input = p.locator("form[data-tool] input[type=file]");
for (const [op, cases] of Object.entries(want)) {
	await p.locator("form[data-tool] select").selectOption(op);
	for (let at = 0; at < cases.length; at += 10) {
		const part = cases.slice(at, at + 10);
		await p.evaluate(() => {
			document.querySelector("#main .result").innerHTML = "<i class=w></i>";
		});
		await input.setInputFiles(part.map((x, i) => ({ name: `f${i}.txt`, mimeType: "text/plain", buffer: Buffer.from(x.text) })));
		await p.waitForFunction(
			() => !document.querySelector("#main .result .w") && document.querySelectorAll("#main .result .block").length,
			null,
			{ timeout: 5000 },
		);
		const got = await p.evaluate(() =>
			[...document.querySelectorAll("#main .result .block")]
				.slice(1)
				.map((b) =>
					b.querySelector("pre") ? { out: b.querySelector("pre").textContent } : { error: b.querySelector(".note").textContent },
				),
		);
		part.forEach((x, i) => {
			const g = got[i] || {};
			ok(
				`${op} ${at + i}`,
				"error" in x ? g.error !== undefined : g.out === x.out,
				JSON.stringify([x.text.slice(0, 60), x.out?.slice(0, 90) ?? x.error, g.out?.slice(0, 90) ?? g.error]),
			);
		});
	}
}
await p.locator("form[data-tool] select").selectOption("JSON format");
const big = "[" + Array.from({ length: 9000 }, (_, i) => `{"id":${i},"n":"row ${i}"}`).join() + "]";
await input.setInputFiles([
	{ name: "big.json", mimeType: "application/json", buffer: Buffer.from(big) },
	{ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{") },
	{ name: "bin.json", mimeType: "x", buffer: Buffer.from([255, 254, 1]) },
	{ name: "huge.json", mimeType: "x", buffer: Buffer.alloc(1000001, 32) },
]);
await p.waitForFunction(() => document.querySelectorAll("#main .result .block").length === 5);
const [d] = await Promise.all([p.waitForEvent("download"), p.locator("#main [data-do=save]").nth(1).click()]);
ok(
	"one result",
	d.suggestedFilename() === "big.json.result.txt" && readFileSync(await d.path(), "utf8") === JSON.stringify(JSON.parse(big), null, 2),
	d.suggestedFilename(),
);
const [e] = await Promise.all([p.waitForEvent("download"), p.locator("#main [data-do=save]").first().click()]);
const all = JSON.parse(readFileSync(await e.path(), "utf8"));
ok(
	"all results",
	e.suggestedFilename() === "uutil-batch-results.json" &&
		all.length === 4 &&
		all[0].text.length > 9e4 &&
		all.slice(1).every((x) => x.error),
	JSON.stringify(all.map((x) => x.error)),
);
await input.setInputFiles(Array.from({ length: 11 }, (_, i) => ({ name: i + ".txt", mimeType: "text/plain", buffer: Buffer.from("x") })));
await p.waitForTimeout(200);
ok("eleven files refused", /at most 10/.test(await p.locator("#toast").textContent()));
ok("a refusal leaves the results alone", await p.evaluate(() => document.querySelector("#main .result").dataset.stale === undefined));
await p.keyboard.press("Control+Enter");
await p.waitForTimeout(200);
ok("the run shortcut keeps them too", (await p.locator("#main .result .block").count()) === 5);
await p.locator("form[data-tool] select").selectOption("URL encode");
await p.waitForTimeout(400);
ok("new conversion clears results", /Choose or drop/.test(await p.locator("#main .result").innerText()));
ok("not in recent", !/"recent":\[""/.test(await p.evaluate(() => localStorage["uutil.workspace.v1"] || "")));
await p.setViewportSize({ width: 390, height: 800 });
ok("no overflow", await p.evaluate(() => document.documentElement.scrollWidth <= 390));
ok("no errors", !errs.length, errs.join("|").slice(0, 200));
await end();
