// Computes the FOLDS table of kit/casemap.blood from this JavaScript engine's case mappings and checks it
// against RegExp's /iu matching. Writes the bytes to target/casefold.bin.
import { writeFileSync } from "node:fs";
const S = (c) => String.fromCodePoint(c),
	one = (s) => {
		const a = [...s];
		return a.length == 1 ? a[0].codePointAt(0) : -1;
	};
const L = (c) => {
		const r = one(S(c).toLowerCase());
		return r < 0 ? c : r;
	},
	U = (c) => {
		const r = one(S(c).toUpperCase());
		return r < 0 ? c : r;
	};
const rep = new Map();
const eq = (a, b) => new RegExp(`^\\u{${a.toString(16)}}$`, "iu").test(S(b));
const manual = new Map([
	[0x1fd3, 0x390],
	[0x1fe3, 0x3b0],
	[0xfb05, 0xfb06],
]);
let bad = [];
for (let c = 0x80; c < 0x110000; c++) {
	if (c >= 0xd800 && c < 0xe000) continue;
	let r = manual.get(c) ?? L(U(c));
	if (r === c) r = L(c);
	if (r !== c) {
		if (eq(r, c)) rep.set(c, r);
		else if (L(c) !== c && eq(L(c), c)) rep.set(c, L(c));
		else bad.push([c.toString(16), r.toString(16)]);
	}
}
console.log("not equivalent", bad.join(" "), rep.size);
// verify idempotent & ascii reps
for (const [c, r] of rep) if (rep.has(r)) console.log("chain", c.toString(16), r.toString(16));
// completeness: compare with regex iu classes on candidates over everything: any c with eq to other but not in map
const F = (c) => (c < 128 ? (c >= 65 && c <= 90 ? c + 32 : c) : (rep.get(c) ?? c));
const exLower = [];
for (let c = 0x80; c < 0x110000; c++) {
	if (c >= 0xd800 && c < 0xe000) continue;
	if (F(c) !== L(c)) exLower.push(c);
}
console.log("lower differs", exLower.length, exLower.map((c) => c.toString(16) + ">" + L(c).toString(16)).join(" "));
// non-u canonical
const C = (c) => {
	if (c > 0xffff) return c;
	const s = S(c).toUpperCase();
	if (s.length !== 1) return c;
	const u = s.charCodeAt(0);
	return c >= 128 && u < 128 ? c : u;
};
const cls = new Map();
for (let c = 0; c < 0x10000; c++) {
	const f = F(c);
	if (!cls.has(f)) cls.set(f, []);
	cls.get(f).push(c);
}
const exN = [];
for (const [f, m] of cls) {
	if (new Set(m.map(C)).size > 1) exN.push(m.map((c) => c.toString(16) + ">" + C(c).toString(16)).join(","));
}
console.log("non-u splits", exN.length, exN.join(" | "));
const cc = new Map();
for (let c = 0; c < 0x10000; c++) {
	const f = C(c);
	if (!cc.has(f)) cc.set(f, []);
	cc.get(f).push(c);
}
for (const [f, m] of cc)
	if (new Set(m.map(F)).size > 1)
		console.log(
			"u splits non-u",
			m.map((c) => c.toString(16)),
		);
// members with class size>2
const big = [...cls].filter(([f, m]) => m.length > 2).map(([f, m]) => m.map((c) => c.toString(16)).join(","));
console.log("big", big.length, big.join(" "));
// runs
const map = [...rep];
const m = rep,
	used = new Set(),
	out = [];
for (const [c, d] of map) {
	if (used.has(c)) continue;
	let best = null;
	for (const st of [1, 2]) {
		let n = 0;
		while (m.get(c + n * st) === c + n * st + (d - c) && !used.has(c + n * st)) n++;
		if (!best || n > best.n) best = { st, n };
	}
	for (let i = 0; i < best.n; i++) used.add(c + i * best.st);
	out.push([c, best.n, best.st, d - c]);
}
const bytes = [];
const v = (n) => {
	while (n >= 128) {
		bytes.push((n & 127) | 128);
		n >>>= 7;
	}
	bytes.push(n);
};
let prev = 0;
for (const [c, n, st, d] of out) {
	v(c - prev);
	prev = c;
	v((n - 1) * 2 + (st - 1));
	v(d < 0 ? -d * 2 - 1 : d * 2);
}
console.log(out.length, bytes.length);
writeFileSync("target/casefold.bin", Buffer.from(bytes));
writeFileSync("target/casefold.json", JSON.stringify([...rep]));
