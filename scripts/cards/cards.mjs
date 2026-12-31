// Draws the icon files and one social card for the site and for every tool.
// Needs Chrome (or CHROME=path) and ImageMagick. Usage: node scripts/cards/cards.mjs [tool-id ...]
import { execFile } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = new URL("../..", import.meta.url).pathname;
const out = `${root}web/public`;
const tmp = `${root}target/cards`;
const only = process.argv.slice(2);
const tools = JSON.parse(readFileSync(`${root}catalog/tools.json`, "utf8")).filter((t) => !only.length || only.includes(t.id));
const page = readFileSync(`${root}web/page.html`, "utf8");
const mark = /<svg viewBox="3 0[\s\S]*?<\/svg>/.exec(page)[0];
const filters = /<svg width="0"[\s\S]*?<\/svg>/.exec(page)[0];
const url = (path, type) => `url(data:${type};base64,${readFileSync(root + path).toString("base64")})`;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const css = `@font-face{font-family:A;src:${url("scripts/cards/Anton-Regular.ttf", "font/ttf")}}
@font-face{font-family:T;src:${url("web/fonts/text.woff2", "font/woff2")}}
@font-face{font-family:T;font-weight:700;src:${url("web/fonts/stamp.woff2", "font/woff2")}}
*{margin:0;box-sizing:border-box}body{background:#0a0a0a;color:#f4f1ea;font:400 30px/1.5 T,monospace}
section{position:relative;width:1200px;height:630px;padding:54px 60px;overflow:hidden;display:flex;flex-direction:column}
h1{font:400 330px/1 A;color:#e62b45;text-transform:uppercase;filter:url(#m);width:max-content;max-width:1080px;margin:auto 0;text-wrap:balance}
.top{display:flex;justify-content:space-between;align-items:center;height:46px}.top svg{height:46px}
b{position:relative;z-index:0;padding:.12em .4em;color:#0a0a0a;text-transform:uppercase;letter-spacing:.06em;white-space:nowrap}b:before{content:"";position:absolute;z-index:-1;inset:0;background:#e62b45;filter:url(#s)}
.home{justify-content:flex-end;gap:34px}.home svg{flex:none;width:1080px;color:#e62b45;filter:url(#r)}.home p{font-size:29px;line-height:1.62;margin-bottom:-12px}`;
const home = `<section class=home>${mark}<p>${tools.length} <b>instant</b> tools for text, data and numbers. they run<br><b>on your device</b>. what you paste <b>never leaves it</b>.</p></section>`;
const card = (t) => `<section><div class=top>${mark}<b>${esc(t.category)}</b></div><h1>${esc(t.name).replace(/\//g, "/<wbr>")}</h1><p>${esc(t.summary)}</p></section>`;
// The name fills the space it has.
const fit = `document.fonts.ready.then(()=>{for(const h of document.querySelectorAll("h1")){const room=630-108-46-h.nextSibling.offsetHeight-50;let n=330;h.style.fontSize=n+"px";while((h.offsetHeight>room||h.scrollWidth>1080)&&n>40)h.style.fontSize=--n+"px"}})`;

rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
mkdirSync(`${out}/cards`, { recursive: true });
async function shoot(name, html, width, height) {
	writeFileSync(`${tmp}/${name}.html`, html);
	await run(process.env.CHROME || "google-chrome-stable", ["--headless", "--hide-scrollbars", "--no-first-run", "--force-device-scale-factor=1", `--user-data-dir=${tmp}/${name}-profile`, "--virtual-time-budget=4000", "--default-background-color=00000000", `--window-size=${width},${height}`, `--screenshot=${tmp}/${name}.png`, `file://${tmp}/${name}.html`]);
	return `${tmp}/${name}.png`;
}
const small = (colors) => ["-dither", "None", "-colors", String(colors), "-strip", "-define", "png:compression-level=9", "-define", "png:exclude-chunks=date,time"];

/** Several cards share one picture, because starting a browser takes longer than drawing. */
async function sheet(n, list) {
	const png = await shoot(`sheet${n}`, `<!doctype html><meta charset=utf-8><style>${css}</style>${filters}${list.map(([, html]) => html).join("")}<script>${fit}</script>`, 1200, 630 * list.length);
	await Promise.all(list.map(([file], i) => run("magick", [png, "-crop", `1200x630+0+${630 * i}`, "+repage", ...small(24), `PNG8:${out}/${file}`])));
}
async function icons() {
	const svg = readFileSync(`${out}/icon.svg`, "utf8");
	const at = (size, pad, back) => `<!doctype html><style>body{margin:0;background:${back};width:${size}px;height:${size}px;display:grid;place-items:center}svg{width:${size - pad * 2}px;display:block}</style>${svg}`;
	await Promise.all([[192, 26], [512, 70]].map(async ([s, pad]) => run("magick", [await shoot(`app${s}`, at(s, pad, "#0a0a0a"), s, s), ...small(16), `PNG8:${out}/app-icon-${s}.png`])));
	await run("magick", [await shoot("apple", at(180, 24, "#0a0a0a"), 512, 512), "-crop", "180x180+0+0", "+repage", ...small(16), `PNG8:${out}/apple-touch-icon.png`]);
	const big = await shoot("ico", at(768, 0, "transparent"), 768, 768);
	await run("magick", [big, "(", "-clone", "0", "-resize", "16x16", ")", "(", "-clone", "0", "-resize", "32x32", ")", "-delete", "0", "-strip", `${out}/favicon.ico`]);
	await run("magick", [big, "-resize", "32x32", "-strip", `${out}/favicon-32x32.png`]);
	copyFileSync(`${out}/manifest.json`, `${out}/site.webmanifest`);
}
const batch = { id: "batch", name: "Batch files", category: "ten at once", summary: "Convert JSON, YAML, CSV, Base64 and URL encoding for up to ten files. They never leave your browser." };
const jobs = tools.map((t) => [`cards/${t.id}.png`, card(t)]);
if (!only.length) jobs.unshift(["card.png", home], ["cards/batch.png", card(batch)]);
const sheets = [];
while (jobs.length) sheets.push(jobs.splice(0, 12));
let n = 0;
await Promise.all([only.length ? null : icons(), ...Array.from({ length: 5 }, async () => { while (sheets.length) await sheet(n++, sheets.shift()); })]);
rmSync(tmp, { recursive: true, force: true });
console.log(`${tools.length} tool cards${only.length ? "" : ", the site card and the icons"} written to web/public`);
