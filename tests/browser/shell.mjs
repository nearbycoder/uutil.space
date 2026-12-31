// Drives the workspace dialog in a real browser and checks each panel.
import { base, browser, end, ok } from "./open.mjs";

const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, permissions: ["clipboard-read", "clipboard-write"] });
const p = await c.newPage();
p.setDefaultTimeout(4000);
const errs = [];
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
p.on("pageerror", (e) => errs.push("PAGE " + e.message));

const store = () => p.evaluate(() => JSON.parse(localStorage.getItem("uutil.workspace.v1") || "{}"));
const text = (s) => p.locator(s).innerText();
const settle = () => p.waitForTimeout(150);
const step = async (name, f) => {
	try {
		await f();
	} catch (e) {
		ok(name, false, e.message.split("\n")[0]);
	}
};
await p.goto(base + "/tools/json-format-validate");
await p.waitForTimeout(400);
await step("tool", async () => {
	await p.click("button[name=_a]:text-is('Minify')");
	await settle();
	ok(
		"minify picks the pressed button",
		(await text("#main .result pre")).trim() === '{"project":"uutil.space","ok":true}',
		await text("#main .result"),
	);
	await p.fill("form[data-tool] textarea", "{bad");
	await p.keyboard.press("Control+Enter");
	await settle();
	ok("bad input shows an error", (await p.locator("#main .result [role=alert]").count()) === 1);
	await p.click("[data-do=example]");
	ok("example restores", (await p.inputValue("form[data-tool] textarea")).includes("project"));
});
await step("find", async () => {
	await p.keyboard.press("Control+k");
	await p.waitForTimeout(400);
	ok("palette opens with all tools", (await p.locator("#shell .hits a").count()) >= 172, String(await p.locator("#shell .hits a").count()));
	await p.keyboard.type("jwt");
	await settle();
	ok(
		"search ranks jwt first",
		(await p.locator("#shell .hits a").first().innerText()).toLowerCase().includes("jwt"),
		await text("#shell .result"),
	);
	await p.keyboard.press("ArrowDown");
	ok("arrow moves to the first hit", await p.evaluate(() => document.activeElement.matches(".hits a")));
	await p.keyboard.press("Escape");
	ok("escape closes", !(await p.evaluate(() => shell.open)));
});
await step("paste", async () => {
	await p.keyboard.press("Control+k");
	await p.click("#shell .tabs [data-view=paste]");
	await settle();
	await p.fill("#shell textarea[name=x]", '{"a":[1,2]}');
	await settle();
	ok("detects JSON", (await text("#shell .result")).includes("Valid JSON"), await text("#shell .result"));
	await p.click("#shell .hits button");
	await settle();
	ok("loads into this tool", (await p.inputValue("form[data-tool] textarea")) === '{"a":[1,2]}');
});
await step("presets", async () => {
	await p.click(".rail [data-view=presets]");
	await settle();
	await p.fill("#shell input[name=name]", "My <b>preset");
	await p.check("#shell input[name=include]");
	await p.click("#shell .acts button");
	await settle();
	const s = await store();
	ok("preset stored", s.presets?.length === 1 && s.presets[0].name === "My <b>preset" && s.presets[0].fields.length > 0, JSON.stringify(s));
	ok("name is escaped", (await text("#shell .item p")).includes("My <b>preset"));
	await p.evaluate(() => {
		document.querySelector("form[data-tool] textarea").value = "";
	});
	await p.click("#shell .item .link");
	await settle();
	ok("preset loads", (await p.inputValue("form[data-tool] textarea")) === '{"a":[1,2]}' && !(await p.evaluate(() => shell.open)));
});
await step("history", async () => {
	await p.click(".rail [data-view=history]");
	await settle();
	await p.click("#shell .acts .stamp");
	await settle();
	ok("history on", (await store()).historyEnabled === true);
	await p.keyboard.press("Escape");
	await p.click("button[name=_a]");
	await settle();
	ok("run recorded", (await store()).history.length === 1);
	await p.click(".rail [data-view=history]");
	await settle();
	ok("entry listed with a date", /\d/.test(await text("#shell .item time")));
	await p.click("#shell .acts .ghost");
	await settle();
	const s = await store();
	ok("off deletes entries", !s.historyEnabled && s.history.length === 0);
});
await step("snippets", async () => {
	await p.click("#shell .tabs [data-view=pads]");
	await settle();
	await p.fill("#shell input[name=name]", "note");
	await p.fill("#shell textarea[name=text]", '[1,"é"]');
	await p.click("#shell .acts .stamp");
	await settle();
	ok("snippet stored", (await store()).scratchpads?.[0]?.text === '[1,"é"]');
	await p.click("#shell .acts .ghost");
	await settle();
	ok("snippet used in tool", (await p.inputValue("form[data-tool] textarea")) === '[1,"é"]');
});
await step("share", async () => {
	await p.click(".rail [data-view=share]");
	await settle();
	await p.check("#shell input[name=include]");
	await p.click("#shell .acts .stamp");
	await settle();
	const url = await p.inputValue("#shell textarea[readonly]");
	ok("link made and copied", url.includes("#recipe=") && (await p.evaluate(() => navigator.clipboard.readText())) === url, url);
	const q = await c.newPage();
	await q.goto(url);
	await q.waitForTimeout(400);
	ok("link fills the tool", (await q.inputValue("form[data-tool] textarea")) === '[1,"é"]');
	await q.close();
});
await step("send", async () => {
	await p.keyboard.press("Escape");
	await p.click("button[name=_a]");
	await settle();
	await p.click("#main .result [data-do=send]");
	await settle();
	await p.keyboard.type("json format");
	await settle();
	await p.click("#shell .hits button >> nth=0");
	await settle();
	ok("output sent to a tool", (await p.inputValue("form[data-tool] textarea")).startsWith("[\n"));
});
await step("offline", async () => {
	await p.click("footer [data-view=offline]");
	await p.waitForTimeout(400);
	ok("offline panel paints", (await text("#offline")).includes("Offline mode is off"), await text("#shell .result"));
	await p.keyboard.press("Escape");
});
await step("other", async () => {
	await p.click("[data-do=star]");
	ok("favorite saved", (await store()).favorites.length === 1);
	await p.click("[data-do=theme]");
	ok("theme saved", (await p.evaluate(() => localStorage["uutil.theme.mode"])) === "github-light");
	await p.goto(base + '/tools/json-format-validate?input={"z":1}&action=minify');
	await p.waitForTimeout(500);
	ok("query link runs", (await text("#main .result")).includes('{"z":1}'), await text("#main .result"));
	await p.goto(base + "/");
	await p.waitForTimeout(300);
	ok("home lists yours", (await p.locator("#yours li").count()) === 1);
});
ok("no console errors", !errs.length, errs.join(" | "));
await end();
