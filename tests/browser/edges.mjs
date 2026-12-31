// Slow and broken connections, keyboard, screen reader text and narrow screens.
import { base, browser, end, ok } from "./open.mjs";

const fresh = async (o = {}) => {
	const p = await (await browser.newContext(o)).newPage();
	p.setDefaultTimeout(5000);
	return p;
};
const said = (p, where) => p.locator(`${where} .said`).textContent();

// A press before the page script arrives must not put the typed text in the address.
let p = await fresh();
await p.route(/assets\/app\./, (r) => r.abort());
await p.goto(`${base}/tools/hmac-generator`);
await p.locator("form[data-tool] textarea").fill("private text");
await p.locator("form[data-tool] button[name=_a]").first().click();
await p.waitForTimeout(300);
ok("no script: the text stays on the page", p.url() === `${base}/tools/hmac-generator` && (await p.locator("form[data-tool] textarea").inputValue()) === "private text", p.url());
await p.goto(`${base}/batch`);
await p.evaluate(() => document.querySelector("form[data-tool]").requestSubmit());
await p.waitForTimeout(300);
ok("no script: batch stays put too", p.url() === `${base}/batch`, p.url());

p = await fresh();
await p.route(/base64-string\.[0-9a-f]+\.wasm/, (r) => setTimeout(() => r.continue(), 1500));
await p.goto(`${base}/tools/base64-string`);
await p.locator("form[data-tool] button[name=_a]").first().click();
await p.waitForSelector("#main .result :text('Loading')");
ok("a slow tool says it is loading", true);
await p.waitForSelector("#main .result pre");
ok("and then runs", !(await p.locator("#main .result").innerText()).includes("Loading"));
ok("the result is announced", (await said(p, "#main")).length > 3, await said(p, "#main"));

p = await fresh();
await p.route(/\.wasm$/, (r) => r.abort());
await p.goto(`${base}/tools/base64-string`);
await p.locator("form[data-tool] button[name=_a]").first().click();
await p.waitForSelector("#main .result [role=alert]");
ok("a tool that cannot load says so", (await p.locator("#main .result").innerText()).includes("could not load"));

p = await fresh({ viewport: { width: 320, height: 640 } });
const files = [];
p.on("request", (r) => files.push(r.url()));
await p.goto(`${base}/`);
await p.waitForTimeout(500);
ok("home loads no runtime", !files.some((u) => /blood-boot|\.wasm/.test(u)));
await p.keyboard.press("/");
await p.waitForSelector("#shell .hits a");
ok("search opens on home", (await p.locator("#shell .hits a").count()) === 172, String(await p.locator("#shell .hits a").count()));
ok("and loads the runtime once", files.filter((u) => /blood-boot/.test(u)).length === 1);
const wide = () => p.evaluate(() => Math.max(shell.scrollWidth - shell.clientWidth, document.documentElement.scrollWidth - innerWidth));
ok("search fits 320 px", (await wide()) <= 0, `${await wide()} px over`);
const at = () => p.evaluate(() => {
	const items = [...document.querySelectorAll("#shell .hits a")];
	return document.activeElement.name === "q" ? "q" : items.indexOf(document.activeElement);
});
for (const [key, want] of [["ArrowUp", 171], ["ArrowDown", 0], ["End", 171], ["Home", 0], ["ArrowDown", 1], ["ArrowUp", 0], ["ArrowUp", "q"], ["ArrowDown", 0], ["ArrowUp", "q"]]) {
	await p.keyboard.press(key);
	ok(`${key} moves to ${want}`, (await at()) === want, String(await at()));
}
await p.keyboard.type("base64");
await p.waitForTimeout(200);
ok("the number of hits is announced", /^\d+ matching tools$/.test(await said(p, "#shell")), await said(p, "#shell"));
await p.click('#shell [value="star:base64-string"]');
await p.waitForTimeout(150);
const stars = () => p.evaluate(() => JSON.parse(localStorage["uutil.workspace.v1"]).favorites.join());
ok("star adds a favorite", (await stars()) === "base64-string", await stars());
ok("the keyboard stays on the star", (await p.evaluate(() => document.activeElement.value)) === "unstar:base64-string");
await p.keyboard.press("Enter");
await p.waitForTimeout(150);
ok("star removes it again", (await stars()) === "", await stars());
await p.keyboard.press("Escape");
await p.click("[data-do=theme]");
const color = () => p.evaluate(() => document.querySelector("[name=theme-color]").content);
ok("browser bar follows the theme", (await color()) === "#f4f1ea");
await p.reload();
ok("also after a reload", (await color()) === "#f4f1ea");
await p.goto(`${base}/tools/qr-reader-generator`);
ok("a file field fits 320 px", (await wide()) <= 0, `${await wide()} px over`);
await p.goto(`${base}/tools/not-here`);
for (const path of ["/apple-touch-icon.png", "/favicon-32x32.png", "/site.webmanifest", "/favicon.ico", "/THIRD-PARTY-NOTICES.txt"]) ok(path, (await p.request.get(base + path)).ok());

// Text from an input method (Japanese, Chinese and others) counts once it is chosen.
p = await fresh();
const ime = await p.context().newCDPSession(p);
await p.goto(`${base}/tools/string-inspector`);
await p.locator("form[data-tool] textarea").first().fill("");
await ime.send("Input.imeSetComposition", { text: "にほんご", selectionStart: 4, selectionEnd: 4 });
await ime.send("Input.insertText", { text: "日本語" });
await p.waitForTimeout(300);
ok("composed text is inspected", /\b9\b/.test(await p.locator("#main .result").innerText()), (await p.locator("#main .result").innerText()).slice(0, 200));
await p.keyboard.press("Control+k");
await p.waitForSelector("#shell .hits a");
await ime.send("Input.imeSetComposition", { text: "jw", selectionStart: 2, selectionEnd: 2 });
await ime.send("Input.insertText", { text: "jwt" });
await p.waitForTimeout(300);
ok("composed text is searched", (await p.locator("#shell .hits a").count()) < 10, String(await p.locator("#shell .hits a").count()));

// Facts the page has already looked up are answered at once; the click must still count.
p = await fresh({ timezoneId: "America/New_York" });
await p.goto(`${base}/tools/cron-job-parser`);
let lost = 0;
for (let i = 0; i < 50; i++) {
	await p.locator("form[data-tool] :is(input,textarea)[data-label]").first().fill(`${i} 9 1 7 *`);
	await p.locator("form[data-tool] button[name=_a]").first().click();
	await p.waitForFunction((want) => document.querySelector("#main .result pre")?.textContent.includes(want), `"${i} 9 1 7 *"`, { timeout: 1500 }).catch(() => lost++);
}
ok("every click counts", !lost, `${lost} of 50 lost`);
p = await fresh({ locale: "ko-KR", timezoneId: "Asia/Seoul" });
await p.goto(`${base}/tools/cron-job-parser`);
await p.locator("form[data-tool] button[name=_a]").first().click();
await p.waitForSelector("#main .result pre");
ok("time zone names are whole", (await p.locator("#main .result pre").textContent()).includes(await p.evaluate(() => /\(.*\)$/.exec(new Date().toString())[0])));

// The preview frame has the page's security policy, which must let its fonts in.
p = await fresh();
await p.goto(`${base}/tools/html-preview`);
const font = await p.evaluate(async () => btoa(String.fromCharCode(...new Uint8Array(await (await fetch(document.querySelector("link[as=font]").href)).arrayBuffer()))));
await p.locator("form[data-tool] textarea").first().fill(`<style>@font-face{font-family:Q;src:url(data:font/woff2;base64,${font})}p{font-family:Q}</style><p>text</p>`);
if (await p.locator("form[data-tool] button[name=_a]").count()) await p.locator("form[data-tool] button[name=_a]").first().click();
await p.waitForSelector("#main .result iframe");
await p.waitForTimeout(500);
ok("previews can bring their own font", (await p.frames().at(-1).evaluate(() => [...document.fonts].map((f) => f.status).join())) === "loaded");
await end();
