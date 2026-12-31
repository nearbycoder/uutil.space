// Real offline mode: turn it on, cut the network, use tools and the dialog.
import { base, browser, end, ok } from "./open.mjs";
const c = await browser.newContext();
const p = await c.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(e.message));
await p.goto(base + "/");
const t = Date.now();
await p.click("footer [data-view=offline]");
await p.click('#offline button:has-text("Turn on")');
await p.waitForSelector('#offline :text("Every tool is ready")', { timeout: 60000 });
const n = await p.evaluate(async () => {
	const [k] = await caches.keys();
	const x = await caches.open(k);
	const ks = await x.keys();
	let size = 0;
	for (const r of ks) size += (await (await x.match(r)).arrayBuffer()).byteLength;
	return { k, files: ks.length, mb: (size / 1e6).toFixed(2) };
});
ok("downloaded", n.files > 10, JSON.stringify(n) + ` ${Date.now() - t} ms`);
await p.waitForFunction(() => navigator.serviceWorker.controller);
{
	const s = await c.newCDPSession(p);
	await s.send("Network.clearBrowserCache");
}
await c.setOffline(true);
const run = async (id, want) => {
	await p.goto(base + "/tools/" + id);
	await p.locator("form[data-tool] button[name=_a]").first().click();
	await p.waitForFunction(() => !document.querySelector("#main .result .empty"));
	const s = await p.locator("#main .result").innerText();
	ok("offline " + id, s.includes(want) && !(await p.locator("#main .result [role=alert]").count()), s.slice(0, 60).replace(/\n/g, " "));
};
await run("json-format-validate", "{");
await run("csv-multi-sort", "name");
await run("unit-converter", "");
await p.goto(base + "/tools/json-format-validate?x=1");
ok("offline with a query", (await p.title()) !== "");
await p.keyboard.press("Control+k");
await p.fill("#shell [name=q]", "csv");
await p.waitForSelector("#shell .result a");
ok("offline search", (await p.locator("#shell .result a").count()) > 5);
ok("fonts", await p.evaluate(() => document.fonts.ready.then((f) => [...f].every((x) => x.status !== "error"))));
const r = await p.goto(base + "/nope").then(
	(r) => r.status(),
	() => "network error",
);
ok("unknown page fails plainly", r === "network error", r);
await c.setOffline(false);
await p.goto(base + "/");
await p.click("footer [data-view=offline]");
await p.click('#offline button:has-text("Turn off")');
await p.waitForSelector('#offline :text("Offline mode is off")');
ok(
	"turned off",
	(await p.evaluate(async () => [(await caches.keys()).length, (await navigator.serviceWorker.getRegistrations()).length])).join() ===
		"0,0",
);
ok("no page errors", !errs.length, errs[0]);
await end();
