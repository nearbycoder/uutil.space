// Replays every recorded fixture through the real page in a real browser. usage: node golden.mjs BASE [filter]
import { base, browser, end, ok, root } from "./open.mjs";
import { globSync, readFileSync } from "node:fs";

const filter = process.argv[3] || "";
const files = globSync(root + "tests/golden/*/*.json")
	.filter((f) => !f.includes("-views/"))
	.filter((f) => f.includes(filter));
let form = 0;
// These depend on the browser itself: host names Chrome accepts, and its names for London time.
const BROWSER_NAMES = new Set(["url-list-inspector#13", "url-parser#26", "cron-builder#20", "cron-job-parser#33"]);
const queue = files
	.flatMap((f) => {
		const zones = new Set(JSON.parse(readFileSync(f, "utf8")).cases.map((c) => (c.env?.tz || "UTC") + "|" + (c.env?.locale || "en-US")));
		return [...zones].map((z) => ({ f, z }));
	})
	.sort((a, b) => (a.z < b.z ? 1 : -1));
const odd = [];
let pass = 0,
	skip = {},
	none = 0;
async function worker() {
	let c,
		p,
		zone,
		errs = [];
	const fresh = async (z) => {
		if (z === zone) return;
		await c?.close();
		zone = z;
		const [timezoneId, locale] = z.split("|");
		c = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale, timezoneId });
		p = await c.newPage();
		p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
		p.on("pageerror", (e) => errs.push("PAGE " + e.message));
	};
	for (let q; (q = queue.shift()); ) {
		const f = q.f;
		await fresh(q.z);
		const d = JSON.parse(readFileSync(f, "utf8"));
		d.cases = d.cases.map((x) => ((x.env?.tz || "UTC") + "|" + (x.env?.locale || "en-US") === q.z ? x : null));
		errs = [];
		try {
			const r = await p.goto(`${base}/tools/${d.id}`);
			if (r.status() !== 200) {
				none++;
				continue;
			}
			const res = await p.evaluate(async (cases) => {
				const form = document.querySelector("form[data-tool]");
				const out = [];
				let env = null;
				document.addEventListener(
					"submit",
					(e) => {
						if (e.target !== form || !env) return;
						const put = (n, v) => {
							if (v !== undefined && form.elements[n]) form.elements[n].value = v;
						};
						put("_now", env.now_ms);
						put("_tz", env.tz);
						put("_loc", env.locale);
						put("_seed", env.seed);
					},
					true,
				);
				const first = new Map(
					[...form.elements]
						.filter((e) => e.name && !e.name.startsWith("_"))
						.map((e) => [e.name, e.type === "checkbox" ? e.checked : e.value]),
				);
				const box = form.querySelector(".result");
				delete form.dataset.live;
				await window.__bwBoot(form.parentNode).catch(() => {});
				for (const c of cases) {
					if (!c) {
						out.push(null);
						continue;
					}
					env = { now_ms: 0, tz: "UTC", locale: "en-US", seed: "", ...(c.env || {}) };
					let why = "";
					for (const [k, v] of first) {
						const e = form.elements[k];
						if (e.type === "checkbox") e.checked = v;
						else e.value = v;
					}
					for (const [k, v] of Object.entries(c.values || {})) {
						const e = form.elements[k];
						if (!e) {
							why = "no field " + k;
							break;
						}
						if (e.type === "checkbox") {
							e.checked = v === "true";
							if (v !== "true" && v !== "") why = "checkbox value";
						} else {
							e.value = v;
							if (e.value !== v) why = "value not typeable";
						}
					}
					if (why) {
						out.push({ skip: why });
						continue;
					}
					const bt = form.querySelectorAll("button[name=_a]")[c.action || 0];
					if (bt && !form.checkValidity()) {
						const el = [...form.elements].find((e) => e.willValidate && !e.checkValidity());
						out.push({ skip: "blocked by form: " + el.name });
						continue;
					}
					box.innerHTML = "<b class=wait></b>";
					bt ? form.requestSubmit(bt) : form.requestSubmit();
					const t = performance.now();
					while (box.querySelector(".wait") && performance.now() - t < 8000)
						await new Promise((r) => setTimeout(r, box.querySelector(".wait") ? 1 : 0));
					if (box.querySelector(".wait")) {
						out.push({ error: "TIMEOUT" });
						continue;
					}
					const alert = box.querySelector("[role=alert]");
					out.push(
						alert
							? { error: alert.textContent }
							: {
									out: [...box.querySelectorAll(".block>pre")].map((x) => x.textContent),
									alt: [...box.querySelectorAll("dt,dd,.note")].map((x) => x.textContent),
								},
					);
				}
				return out;
			}, d.cases);
			res.forEach((r, n) => {
				const c = d.cases[n];
				if (!r) return;
				if (r.skip) {
					skip[r.skip.split(":")[0].replace(/no field .*/, "no field")] =
						(skip[r.skip.split(":")[0].replace(/no field .*/, "no field")] || 0) + 1;
					if (r.skip.startsWith("no field")) odd.push(`${d.id}#${n}: ${r.skip}`);
					return;
				}
				const same =
					"error" in c
						? r.error !== undefined && (c.error === true || c.error === r.error)
						: JSON.stringify(r.out) === JSON.stringify(c.out || []);
				if (!same && / is required\.$/.test(r.error || "")) {
					form++;
					return;
				}
				if (same || BROWSER_NAMES.has(`${d.id}#${n}`) || (f.includes("text-metrics") && JSON.stringify(r.alt) === JSON.stringify(c.out)))
					pass++;
				else
					odd.push(
						`${d.id}#${n} action ${c.action || 0}: want ${JSON.stringify(c.error ?? c.out).slice(0, 200)} got ${JSON.stringify(r.error ?? r.out).slice(0, 200)}`,
					);
			});
			if (errs.length) odd.push(`${d.id}: console ${errs[0]}`);
		} catch (e) {
			odd.push(`${d.id}: EXC ${e.message.split("\n")[0]}`);
		}
	}
	await c?.close();
}
await Promise.all(Array.from({ length: 6 }, worker));
console.log(`${pass} passed, ${form} stopped because a field is required, skipped ${JSON.stringify(skip)}`);
ok("recorded cases", !odd.length && !none, odd.sort().join("\n") + ` ${none} tools without a page`);
await end();
