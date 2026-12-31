// Old links and saved data, history limits, blocked storage, focus, long text and small QR codes.
import { base, browser, end, ok, root } from "./open.mjs";

const errs = [];
const page = async (init) => {
	const c = await browser.newContext();
	if (init) await c.addInitScript(init);
	const p = await c.newPage();
	p.setDefaultTimeout(20000);
	p.on("pageerror", (e) => errs.push(e.message));
	return p;
};
const res = (p) => p.locator("#main .result").innerText();
const wait = (p, ms = 500) => p.waitForTimeout(ms);
const area = (p) => p.locator("form[data-tool] textarea").first().inputValue();
const toast = (p) => p.locator("#toast").textContent();
const T = {
	async recipes() {
		for (const [id, label, v] of [
			["json-format-validate", '{"foo":"bar"}', '{"mine":1}'],
			["html-entity", "&", "<b>"],
		]) {
			const p = await page();
			await p.goto(
				base +
					`/tools/${id}#recipe=` +
					encodeURIComponent(JSON.stringify({ version: 1, toolId: id, fields: [{ label, kind: "input", value: v }] })),
			);
			await wait(p);
			ok("old link " + id, (await area(p)) === v, await toast(p));
		}
		const p = await page();
		await p.goto(
			base +
				"/tools/html-entity#recipe=" +
				encodeURIComponent(JSON.stringify({ version: 1, toolId: "html-entity", fields: [{ label: "zzz", kind: "input", value: "q" }] })),
		);
		await wait(p);
		ok("no match is reported", /None of the saved/.test(await toast(p)));
		const s = await page();
		await s.goto(
			base +
				"/tools/slug-generator#recipe=" +
				encodeURIComponent(
					JSON.stringify({
						version: 1,
						toolId: "slug-generator",
						fields: [{ label: await (async () => "Slug separator")(), kind: "setting", value: "+" }],
					}),
				),
		);
		await wait(s);
		ok(
			"unknown select value ignored",
			(await s.locator("form[data-tool] select").first().inputValue()) !== "",
			await s.locator("form[data-tool] select").first().inputValue(),
		);
	},
	async actions() {
		const p = await page();
		await p.goto(base + "/tools/unit-converter?action=run-tool&autorun=1");
		await wait(p, 900);
		ok("?action=run-tool", !/appears here/.test(await res(p)), (await res(p)).slice(0, 40));
		await p.goto(base + "/tools/json-format-validate?input=%7B%7D&action=validate");
		await wait(p, 700);
		ok("?action=validate", /Valid JSON/.test(await res(p)));
		await p.goto(base + "/tools/json-format-validate?action=minify");
		await wait(p, 700);
		ok("?action alone waits", /appears here/.test(await res(p)));
		{
			await p.goto(base + "/?input=1700000001");
			await wait(p, 900);
			ok("home ?input", p.url().includes("unix-time-converter?input=1700000001"));
		}
	},
	async history() {
		const p = await page(
			() =>
				localStorage.getItem("uutil.workspace.v1") || localStorage.setItem("uutil.workspace.v1", '{"historyEnabled":true,"retention":7}'),
		);
		await p.goto(base + "/tools/json-format-validate");
		const n = () => p.evaluate(() => (JSON.parse(localStorage["uutil.workspace.v1"]).history || []).length);
		await p.locator("textarea").first().fill("{bad");
		await p.locator("button[name=_a]").first().click();
		await wait(p);
		ok("failed run kept", (await n()) === 1);
		await p
			.locator("form[data-tool] textarea")
			.first()
			.fill('"' + "x".repeat(150000) + '"');
		await p.locator("form[data-tool] button[name=_a]").first().click();
		await wait(p, 900);
		ok("too large refused", (await n()) === 1 && /too large to keep/.test(await toast(p)), await toast(p));
		await p.goto(base + "/tools/text-truncate");
		await p.locator("form[data-tool] textarea").first().fill("x".repeat(150000));
		await p.click(".do [data-view=presets]");
		await wait(p);
		const save = p.locator("#shell button[value=save]");
		await save.focus();
		await p.keyboard.press("Enter");
		await wait(p);
		ok("settings saved despite large input", /Preset saved/.test(await toast(p)), await toast(p));
		ok("focus stays", (await p.evaluate(() => document.activeElement.value)) === "save");
		await p.locator('#shell button[value^="drop:"]').focus();
		await p.keyboard.press("Enter");
		await wait(p);
		ok("focus after delete stays in dialog", await p.evaluate(() => document.querySelector("#shell").contains(document.activeElement)));
	},
	async lists() {
		const p = await page(
			() =>
				localStorage.getItem("uutil.workspace.v1") ||
				localStorage.setItem("uutil.workspace.v1", '{"favorites":["base32-codec","html-entity"],"recent":["html-entity"]}'),
		);
		await p.goto(base + "/");
		await p.click(".corner [data-view=find]");
		await wait(p, 700);
		await p.click('#shell [value="unstar:base32-codec"]');
		await wait(p);
		await p.click("#shell [value=forget]");
		await wait(p);
		const s = await p.evaluate(() => JSON.parse(localStorage["uutil.workspace.v1"]));
		ok("favorite removed, recent cleared", s.favorites.join() === "html-entity" && !s.recent.length, JSON.stringify(s.favorites));
	},
	async blocked() {
		const p = await page(() =>
			Object.defineProperty(window, "localStorage", {
				get() {
					throw new DOMException("blocked", "SecurityError");
				},
			}),
		);
		await p.goto(base + "/tools/json-format-validate");
		await p.locator("button[name=_a]").first().click();
		await wait(p);
		ok("storage blocked: tool runs", /project/.test(await res(p)));
		await p.click(".do [data-view=share]");
		await wait(p);
		ok("storage blocked: share works", !/Open a tool first/.test(await p.locator("#shell .result").innerText()));
	},
	async theme() {
		const p = await page(() => localStorage.setItem("uutil.shiki.theme", "github-light"));
		await p.goto(base + "/");
		ok("old theme key", (await p.evaluate(() => document.documentElement.dataset.theme)) === "light");
	},
	async example() {
		const p = await page();
		await p.goto(base + "/tools/base64-image");
		await p.click("[data-do=example]");
		ok("example goes to the text area", (await area(p)).startsWith("data:image"));
	},
	async type() {
		const p = await page();
		await p.goto(base + "/tools/csv-to-json");
		await p.locator("form[data-tool] textarea").first().fill("déjà vu, élève ".repeat(15000));
		const ms = await p.evaluate(async () => {
			const t = document.querySelector("form[data-tool] textarea");
			t.focus();
			t.setSelectionRange(1000, 1000);
			await new Promise((r) => setTimeout(r, 300));
			const a = performance.now();
			document.execCommand("insertText", false, "x");
			t.offsetHeight;
			await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
			return Math.round(performance.now() - a);
		});
		ok("typing in 225K French characters", ms < 60, ms + " ms");
	},
	async qr() {
		for (const [f, want] of ["uhd2.png", "hd2.png", "a.svg"].map((f) => [f, "https://uutil.space"])) {
			const p = await page();
			await p.goto(base + "/tools/qr-reader-generator");
			await wait(p, 400);
			const a = Date.now();
			await p.setInputFiles("form[data-tool] input[type=file]", root + "tests/browser/fixtures/" + f);
			await p
				.waitForFunction(() => !/appears here/.test(document.querySelector("#main .result").innerText), null, { timeout: 40000 })
				.catch(() => {});
			ok("QR " + f, (await res(p)).includes(want), `${Date.now() - a} ms ${(await res(p)).slice(0, 60)}`);
		}
	},
};
await Promise.all(
	Object.entries(T).map(async ([n, f]) => {
		try {
			await f();
		} catch (e) {
			ok(n, false, e.message.slice(0, 200));
		}
	}),
);
ok("no page errors", !errs.length, errs.join("|").slice(0, 300));
await end();
