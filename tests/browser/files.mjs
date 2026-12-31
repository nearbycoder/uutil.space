// File inputs, secrets and image downloads in a real browser.
import { base, browser, end, ok } from "./open.mjs";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const c = await browser.newContext({ acceptDownloads: true });
const p = await c.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(e.message));
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
p.setDefaultTimeout(5000);
const tmp = join(mkdtempSync(join(tmpdir(), "uutil-")), "qr.png");
const res = () => p.locator("#main .result");
const text = "https://uutil.space/?q=grüße 漢字";
await p.goto(base + "/tools/qr-reader-generator");
await p.locator("form[data-tool] textarea,form[data-tool] input[type=text]").first().fill(text);
await p.locator("button[name=_a]").first().click();
await p.waitForSelector("#main .result img");
const [d] = await Promise.all([p.waitForEvent("download"), p.click("#main .result [data-do=save]")]);
await d.saveAs(tmp);
const png = readFileSync(tmp);
ok("QR downloads as PNG", png.subarray(1, 4) + "" === "PNG" && d.suggestedFilename() === "qr-code.png", png.length + " bytes");
await p.setInputFiles("form[data-tool] input[type=file]", tmp);
await p.waitForSelector("#main .result pre");
ok("QR reads back", (await p.locator("#main .result pre").textContent()) === text, await p.locator("#main .result pre").textContent());
ok("file cleared after use", await p.evaluate(() => [...document.querySelectorAll(".file input")].every((x) => !x.value)));
await p.locator("button[name=_a]").first().click();
await p.waitForSelector("#main .result img");
ok("making again works after reading", true);
await p.setInputFiles("form[data-tool] input[type=file]", { name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
await p.waitForSelector("text=Choose a recognized image file.");
ok("text file refused", true);
await p.setInputFiles("form[data-tool] input[type=file]", { name: "a.png", mimeType: "image/png", buffer: Buffer.from("x") });
await p.waitForSelector("text=Could not decode uploaded image.");
ok("broken image refused", true);
await p.goto(base + "/tools/base64-image");
await p.setInputFiles("form[data-tool] input[type=file]", tmp);
await p.waitForFunction(() => document.querySelector("form[data-tool] textarea").value.startsWith("iVBORw0KGgo"));
ok("image to Base64", true);
const n = await p.locator("button[name=_a]").count();
for (let i = 0; i < n; i++) {
	await p.locator("button[name=_a]").nth(i).click();
	await p.waitForTimeout(150);
}
ok(
	"Base64 back to an image",
	(await p.locator("#main .result img").count()) === 1,
	`${n} actions; ` + (await res().innerText()).slice(0, 80),
);
if (await p.locator("#main .result img").count()) {
	const [e] = await Promise.all([p.waitForEvent("download"), p.click("#main .result .block:has(img) [data-do=save]")]);
	ok("image name", /^image\.png$/.test(e.suggestedFilename()), e.suggestedFilename());
}
await p.goto(base + "/tools/hmac-generator");
const s = p.locator("[data-secret]");
await p.click("[data-do=reveal]");
ok("secret shown", (await s.getAttribute("type")) === "text");
await p.click("[data-do=reveal]");
ok("secret hidden", (await s.getAttribute("type")) === "password");
await s.fill("TOPSECRET");
await p.click(".do [data-view=share]");
await p.waitForTimeout(300);
ok(
	"secret not in share dialog",
	!(
		await p.evaluate(
			() =>
				[...document.querySelectorAll("#shell input,#shell textarea")].map((x) => x.value).join() +
				document.querySelector("#shell").innerHTML,
		)
	).includes("TOPSECRET"),
);
ok("no errors", !errs.length, errs.join("|").slice(0, 200));
await end();
