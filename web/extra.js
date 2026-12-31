/** Loaded when a tool first needs it: facts only the browser knows, and file formats. */
const lines = (s) => s.split("\n");
const facts = {
	/** `date:MS:OPTIONS`: a formatted date. */
	date: (s) => {
		const i = s.indexOf(":");
		return new Intl.DateTimeFormat(navigator.language, JSON.parse(s.slice(i + 1))).format(+s.slice(0, i));
	},
	/** `zonename:MS`: what the browser calls the local time zone at that moment. */
	zonename: (ms) => /\((.*)\)$/s.exec(new Date(+ms).toString())?.[1] ?? "",
	/** `zone:NAME:FROM:TO`: UTC offsets of a time zone. */
	zone: (s) => zone(.../^(.*):(-?\d+):(-?\d+)$/s.exec(s).slice(1)),
	/** `pixels:N`: the last chosen picture at full size, when a smaller copy was not enough. */
	pixels: () => grey(picture, 1),
	/** `text:METHOD:[…]`: full Unicode case mapping or normalization. */
	text: (s) => {
		const i = s.indexOf(":");
		const method = s.slice(0, i);
		return ["toLowerCase", "toUpperCase", "normalize"].includes(method) ? JSON.stringify(JSON.parse(s.slice(i + 1)).map((x) => x[method]())) : "!";
	},
	/** `rank:SENSITIVITY:[…]`: positions in natural order; equal texts share one. */
	rank: (s) => {
		const i = s.indexOf(":");
		const { compare } = new Intl.Collator("en", { numeric: true, sensitivity: s.slice(0, i) });
		const all = JSON.parse(s.slice(i + 1));
		const order = all.map((_, n) => n).sort((a, b) => compare(all[a], all[b]));
		const ranks = [];
		let rank = 0;
		order.forEach((n, at) => {
			if (at && compare(all[order[at - 1]], all[n])) rank++;
			ranks[n] = rank;
		});
		return JSON.stringify(ranks);
	},
	/** `words:LOCALE\nTEXT`: the canonical locale, then one word on each line. */
	words: (s) => {
		const i = s.indexOf("\n");
		const [locale] = Intl.getCanonicalLocales(s.slice(0, i));
		if (!locale || !Intl.Segmenter.supportedLocalesOf([locale]).length) return "";
		return [locale, ...Array.from(new Intl.Segmenter(locale, { granularity: "word" }).segment(s.slice(i + 1))).filter((x) => x.isWordLike).map((x) => x.segment)].join("\n");
	},
	/** `hosts:A\nB`: the ASCII form of each name, empty when it is not allowed. */
	hosts: (s) => lines(s).map((name) => {
		try { return new URL(`http://${name}/`).hostname; } catch { return ""; }
	}).join("\n"),
	/** `dateparse:TEXT`: milliseconds or NaN. */
	dateparse: (s) => String(Date.parse(s)),
	/** `sjis:HEX\nHEX`: decoded Shift-JIS, one line for each segment. */
	sjis: (s) => lines(new TextDecoder("shift_jis").decode(Uint8Array.from(s.match(/../g) || [], (h) => parseInt(h, 16)))).join("\n"),
	/** `seq:NAME\nTEXT`: the emoji sequences of a kind that occur in the text, one on each line. */
	seq: (s) => {
		const i = s.indexOf("\n");
		const name = s.slice(0, i);
		const text = s.slice(i + 1);
		const any = new RegExp(`(?=(\\p{${name}}))`, "gv");
		const whole = new RegExp(`^\\p{${name}}$`, "v");
		const out = new Set();
		// The longest one at each position, then the shorter ones it starts with.
		for (const longest of new Set(Array.from(text.matchAll(any), (m) => m[1]))) {
			let part = "";
			for (const c of longest) if (whole.test((part += c))) out.add(part);
		}
		return [...out].join("\n");
	},
	/** `prop:NAME`: every code point where membership of a Unicode property changes. */
	prop: (name) => {
		const re = new RegExp(`^\\p{${name}}$`, "u");
		const out = [];
		for (let c = 0, was = false; c < 0x110000; c++) {
			const is = re.test(String.fromCodePoint(c));
			if (is !== was) out.push(c);
			was = is;
		}
		return out.join(",");
	},
};
/** Answers one question, or `!` when the browser cannot. */
export function answer(what) {
	const i = what.indexOf(":");
	try { return facts[what.slice(0, i)](what.slice(i + 1)); } catch { return /^(words|prop):/.test(what) ? "" : "!"; }
}
function zone(timeZone, first, last) {
	const [from, to] = [+first, +last];
	const f = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", era: "short" });
	const n = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" });
	const offset = (ms) => {
		const p = {};
		for (const { type, value } of f.formatToParts(ms)) p[type] = value;
		const d = new Date(0);
		d.setUTCFullYear(p.era[0] === "B" ? 1 - p.year : +p.year, p.month - 1, p.day);
		return (d.setUTCHours(p.hour, p.minute, p.second) - ms) / 1000;
	};
	const label = (ms) => n.formatToParts(ms).find((p) => p.type === "timeZoneName").value.replaceAll(" ", "");
	const start = new Date(0).setUTCFullYear(from, 0, 1) - 864e5 * 2;
	let at = start;
	let cur = offset(at);
	const out = [`-9000000000000000 ${cur} ${label(at)}`];
	// Some zones changed twice within a week.
	for (const end = new Date(0).setUTCFullYear(to + 1, 0, 3); at < end; at += 864e5 * 3) {
		const next = offset(at + 864e5 * 3);
		if (next === cur) continue;
		let lo = at / 1000;
		let hi = lo + 86400 * 3;
		while (hi - lo > 1) {
			const mid = Math.floor((lo + hi) / 2);
			if (offset(mid * 1000) === cur) lo = mid;
			else hi = mid;
		}
		cur = next;
		out.push(`${hi * 1000} ${cur} ${label(hi * 1000)}`);
	}
	return out.join(";");
}

let picture;
let pictures = 0;
/** A picture drawn at `k` times its size, as `WIDTH HEIGHT BASE64` with one grey byte for each pixel. */
function grey(img, k) {
	const w = Math.max(1, Math.round(img.naturalWidth * k));
	const h = Math.max(1, Math.round(img.naturalHeight * k));
	const c = document.createElement("canvas");
	c.width = w;
	c.height = h;
	const x = c.getContext("2d", { willReadFrequently: true });
	x.fillStyle = "#fff";
	x.fillRect(0, 0, w, h);
	x.drawImage(img, 0, 0, w, h);
	const d = x.getImageData(0, 0, w, h).data;
	const g = new Uint8Array(w * h);
	for (let i = 0, j = 0; i < d.length; i += 4) g[j++] = (d[i] * 54 + d[i + 1] * 183 + d[i + 2] * 19) >> 8;
	let s = "";
	for (let i = 0; i < g.length; i += 32768) s += String.fromCharCode(...g.subarray(i, i + 32768));
	return `${w} ${h} ${btoa(s)}`;
}

export const readers = {
	async texts(files, readText) {
		if (files.length > 10) throw "Choose at most 10 files.";
		return JSON.stringify(await Promise.all(files.map(async (f) => {
			try { return { name: f.name, text: await readText(f) }; } catch (e) { return { name: f.name, error: e }; }
		})));
	},
	async dataurl([file]) {
		if (!file.type.startsWith("image/")) throw "Choose a recognized image file.";
		if (file.size > 10485760) throw "Images must be 10 MB or smaller.";
		return new Promise((ok, no) => {
			const r = new FileReader();
			r.onload = () => ok(r.result);
			r.onerror = () => no("This file could not be read.");
			r.readAsDataURL(file);
		});
	},
	async luma([file]) {
		if (!file.type.startsWith("image/")) throw "Choose a recognized image file.";
		if (file.size > 10485760) throw "QR images must be 10 MB or smaller.";
		// An <img> also reads SVG, which createImageBitmap refuses.
		const img = new Image();
		img.src = URL.createObjectURL(file);
		try { await img.decode(); } catch { throw "Could not decode uploaded image."; } finally { URL.revokeObjectURL(img.src); }
		const side = Math.max(img.naturalWidth, img.naturalHeight);
		if (!side) throw "Could not decode uploaded image.";
		if (side > 4096) throw "QR images must be no larger than 4096 × 4096 pixels.";
		if (side <= 1000) return grey(img, 1);
		picture = img;
		return `${grey(img, 1000 / side)} pixels:${++pictures}`;
	},
};
