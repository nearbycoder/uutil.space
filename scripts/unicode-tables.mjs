// Writes tools/text/ucd_tables.blood: compact Unicode tables derived from this JavaScript engine,
// so the Blood tools agree with the browsers' own case mapping, normalization and segmentation.
// Usage: node scripts/unicode-tables.mjs
import { writeFileSync } from "node:fs";
import { brotliCompressSync } from "node:zlib";

const MAX = 0x110000;
const chars = [];
for (let c = 0; c < MAX; c++) if (c < 0xd800 || c > 0xdfff) chars.push(c);
const S = String.fromCodePoint;
const cps = (s) => Array.from(s, (c) => c.codePointAt(0));
const tables = [];

function varint(out, n) {
	while (n >= 128) {
		out.push((n & 127) | 128);
		n = Math.floor(n / 128);
	}
	out.push(n);
}
const zig = (n) => (n < 0 ? -n * 2 - 1 : n * 2);

function add(name, doc, bytes) {
	const br = brotliCompressSync(Buffer.from(bytes)).length;
	console.log(`${name.padEnd(12)} ${bytes.length} raw ${br} br`);
	tables.push(
		`/// ${doc}\npub const ${name}: [u8; ${bytes.length}] = [\n${bytes.join(", ").replace(/(.{1,180})(?:, |$)/g, "    $1,\n")}]\n`,
	);
}

// ── Case: runs of uppercase characters and the distance to their lowercase form ──
{
	const lower = new Map();
	const upper = new Map();
	const special = [];
	for (const c of chars) {
		const lo = cps(S(c).toLowerCase());
		const up = cps(S(c).toUpperCase());
		if (lo.length === 1 && lo[0] !== c) lower.set(c, lo[0]);
		else if (lo.length > 1 && c !== 0x130) throw new Error(`lower ${c}`);
		if (up.length === 1 && up[0] !== c) upper.set(c, up[0]);
		else if (up.length > 1) special.push([c, up]);
	}
	const runs = [];
	const keys = [...lower.keys()];
	for (let i = 0; i < keys.length; ) {
		const at = keys[i];
		const delta = lower.get(at) - at;
		let best = [1, 1];
		for (const step of [1, 2]) {
			let n = 1;
			while (lower.get(at + n * step) === at + n * step + delta) n++;
			if (step === 2 && best[0] > 1) continue;
			if (n > best[0]) best = [n, step];
		}
		const [n, step] = best;
		runs.push([at, n, step, delta]);
		for (let k = 0; k < n; k++) lower.delete(at + k * step);
		while (i < keys.length && !lower.has(keys[i])) i++;
	}
	runs.sort((a, b) => a[0] - b[0]);
	const out = [];
	let last = 0;
	for (const [at, n, step, delta] of runs) {
		varint(out, at - last);
		varint(out, n * 2 + (step - 1));
		varint(out, zig(delta));
		last = at;
	}
	// What reading the runs backwards gets wrong becomes an exception list.
	const back = (c) => {
		for (const [at, n, step, delta] of runs) {
			const x = c - delta;
			if (x >= at && x < at + n * step && (x - at) % step === 0) return x;
		}
		return c;
	};
	const wrong = [];
	for (const c of chars) {
		if (special.some((s) => s[0] === c)) continue;
		if (back(c) !== (upper.get(c) ?? c)) wrong.push([c, [upper.get(c) ?? c]]);
	}
	console.log(`case: ${runs.length} runs, ${wrong.length} exceptions, ${special.length} long`);
	add("CASE", "Uppercase runs: gap, count and step, signed distance to lowercase.", out);
	const ex = [];
	last = 0;
	let prev = 0;
	for (const [c, to] of [...wrong, ...special].sort((a, b) => a[0] - b[0])) {
		varint(ex, c - last);
		ex.push(to.length);
		for (const t of to) {
			varint(ex, zig(t - prev));
			prev = t;
		}
		last = c;
	}
	add("UPPER", "Uppercase exceptions: gap, length, then signed distances between results.", ex);
}

function ranges(classOf) {
	const out = [];
	let end = 0;
	let count = 0;
	for (let i = 0; i < chars.length; ) {
		const c = chars[i];
		const k = classOf(c);
		if (!k) {
			i++;
			continue;
		}
		let j = i;
		while (j + 1 < chars.length && chars[j + 1] === chars[j] + 1 && classOf(chars[j + 1]) === k) j++;
		out.push([c - end, chars[j] - c, k]);
		end = chars[j] + 1;
		count++;
		i = j + 1;
	}
	console.log(`${count} ranges`);
	return out;
}

{
	const out = [];
	const L = /\p{L}/u;
	const N = /\p{N}/u;
	const M = /\p{M}/u;
	for (const [gap, len, k] of ranges((c) => {
		const s = S(c);
		return L.test(s) ? 1 : N.test(s) ? 2 : M.test(s) ? 3 : 0;
	})) {
		varint(out, gap);
		varint(out, len * 4 + k);
	}
	add("LNM", "Letters (1), numbers (2) and marks (3): gap, then length * 4 + class.", out);
}

// ── Around a capital sigma, observed from toLowerCase ──
{
	const sigma = "\u03a3";
	const final = "\u03c2";
	const unassigned = /\p{Cn}/u;
	const spans = [];
	let open = null;
	for (const c of chars) {
		const s = S(c);
		if (unassigned.test(s)) continue;
		const cased = !`A${sigma}${s}`.toLowerCase().startsWith(`a${final}`);
		const ignorable = !cased && `A${s}${sigma}`.toLowerCase().endsWith(final);
		// Letters with a counterpart are known from the case tables.
		const low = s.toLowerCase();
		const up = s.toUpperCase();
		const pair = low === s ? up !== s && up.toLowerCase() === s : [...low].length === 1;
		if (cased && pair) {
			if (open?.[2] === 2) open = null;
			continue;
		}
		const k = cased ? 1 : ignorable ? 2 : 0;
		if (open && open[2] === k) open[1] = c;
		else {
			open = k ? [c, c, k] : null;
			if (open) spans.push(open);
		}
	}
	const out = [];
	let end = 0;
	for (const [a, z, k] of spans) {
		varint(out, a - end);
		varint(out, (z - a) * 4 + k);
		end = z + 1;
	}
	console.log(`sigma: ${spans.length} spans`);
	add("SIGMA", "Next to a sigma: cased letters without a counterpart (1), ignorable (2), as in LNM.", out);
}

// ── Grapheme clusters, observed from Intl.Segmenter ──
{
	const seg = new Intl.Segmenter("en", { granularity: "grapheme" });
	const one = (s) => {
		let n = 0;
		for (const _ of seg.segment(s)) n++;
		return n === 1;
	};
	const KA = "\u0915";
	const VIRAMA = "\u094d";
	const odd = [];
	const classOf = (c) => {
		const s = S(c);
		if (c === 13 || c === 10) return 4;
		if (c >= 0xac00 && c <= 0xd7a3) return 0; // LV and LVT are computed
		if (c === 0x200d) return 0; // ZWJ is computed
		if (c >= 0x1f1e6 && c <= 0x1f1ff) return 0; // regional indicators are computed
		const after = one(`a${s}`);
		if (after) {
			if (one(KA + s + KA)) return 11;
			// Extend survives between a pictograph and ZWJ; SpacingMark does not.
			if (one(`\u{1f600}${s}\u200d\u{1f600}`)) {
				if (!one(KA + s + VIRAMA + KA)) odd.push(c);
				return 1;
			}
			return 2;
		}
		if (!one(`${s}\u0301`)) return 4;
		if (one(`${s}a`)) return 3;
		if (one(`${s}\u200d\u{1f600}`)) return 8;
		if (one(s + VIRAMA + KA)) return 10;
		if (one(`${s}\uac00`)) return 5;
		if (one(`\uac00${s}`)) return one(`${s}\u1161`) ? 6 : 7;
		return 0;
	};
	const memo = new Map();
	const out = [];
	for (const [gap, len, k] of ranges((c) => {
		if (!memo.has(c)) memo.set(c, classOf(c));
		return memo.get(c);
	})) {
		varint(out, gap);
		varint(out, len * 16 + k);
	}
	console.log("Extend that breaks a conjunct:", odd.map((c) => c.toString(16)).join(" "));
	add("GRAPHEME", "Grapheme break classes: gap, then length * 16 + class (see grapheme.blood).", out);
}

// ── Normalization ──
{
	const gaps = [];
	const heads = [];
	const first = [];
	const rest = [];
	let last = 0;
	let prev = [0];
	let n = 0;
	for (const c of chars) {
		if (c >= 0xac00 && c <= 0xd7a3) continue;
		const s = S(c);
		const d = s.normalize("NFD");
		const k = s.normalize("NFKD");
		let to;
		let kind;
		if (d !== s) {
			const all = cps(d);
			if (all.length === 1) to = all;
			else {
				// One step: everything but the last mark recomposed, when that gives one character.
				const head = cps(S(...all.slice(0, -1)).normalize("NFC"));
				to = head.length === 1 ? [head[0], all.at(-1)] : all;
			}
			const pair = to.length === 2 && S(...to).normalize("NFC") === s;
			kind = pair ? 0 : 1;
			if (cps(S(...to).normalize("NFD")).join() !== all.join()) throw new Error("nfd");
			if (k !== S(...to).normalize("NFKD")) throw new Error(`mixed ${c}`);
		} else if (k !== s) {
			to = cps(k);
			kind = 2;
		} else continue;
		varint(gaps, c - last);
		heads.push(to.length * 4 + kind);
		to.forEach((t, i) => {
			varint(i ? rest : first, zig(t - (prev[i] ?? to[i - 1])));
		});
		prev = to;
		last = c;
		n++;
	}
	console.log(`${n} decompositions`);
	// Four streams, because Brotli finds more repetition in each than in one interleaved list.
	add("DECOMP_GAPS", "Decompositions: distance between decomposing characters.", gaps);
	add("DECOMP_HEADS", "Result length * 4 + kind (0 composes, 1 canonical only, 2 compatibility).", heads);
	add("DECOMP_FIRST", "Signed distance between first result characters.", first);
	add(
		"DECOMP_REST",
		"Signed distances of the other characters, from the same place in the previous result or, when that was shorter, from the character before.",
		rest,
	);
}
{
	// Canonical combining class, recovered by sorting: x sorts before y when ccc(x) > ccc(y).
	const marks = chars.filter((c) => c >= 0x300 && /\p{M}/u.test(S(c)));
	const swaps = (a, b) => {
		const s = `a${S(a)}${S(b)}`;
		return s.normalize("NFD") !== s && cps(s.normalize("NFD"))[1] === cps(S(b).normalize("NFD"))[0];
	};
	const plain = marks.filter((c) => S(c).normalize("NFD") === S(c));
	// ccc is 0 when it never moves, in either order, past a low and a high class.
	const zero = (c) => !swaps(0x345, c) && !swaps(c, 0x334) && c !== 0x334 && c !== 0x345;
	const list = plain.filter((c) => !zero(c));
	const cmp = (a, b) => (swaps(a, b) ? 1 : swaps(b, a) ? -1 : 0);
	const sorted = [...list].sort((a, b) => cmp(a, b) || a - b);
	const rank = new Map();
	let r = 0;
	sorted.forEach((c, i) => {
		if (i === 0 || cmp(sorted[i - 1], c) !== 0) r++;
		rank.set(c, r);
	});
	console.log(`${list.length} combining marks in ${r} classes`);
	const out = [];
	for (const [gap, len, k] of ranges((c) => rank.get(c) ?? 0)) {
		varint(out, gap);
		varint(out, len * 64 + k);
	}
	add("CCC", "Canonical combining order (ranks, not class numbers): gap, then length * 64 + rank.", out);
}

console.log(`Unicode ${process.versions.unicode}`);
writeFileSync(
	new URL("../tools/text/ucd_tables.blood", import.meta.url),
	`// Generated by \`node scripts/unicode-tables.mjs\` (Unicode ${process.versions.unicode}); do not edit.\nnamespace text.ucd\n\n${tables.join("\n")}`,
);
