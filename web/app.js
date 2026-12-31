// Browser glue for the Blood islands: it fills in what WASM cannot know (clock, zone, randomness),
// submits forms, and carries out the effects a run asks for. Tool logic lives in tools/*, not here.
//
// Every run is one `submit` event. Order: `before` (capture) -> blood-boot -> the island writes its
// result and a JSON effect list into the form's first child -> `after` (bubble) runs the effects.

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const KEY = "uutil.workspace.v1";
const tool = $("form[data-tool]");
const shell = $("#shell");
const toolId = tool?.dataset.tool || "";
const answers = new Map();

/* ---------- Storage ---------- */

const load = () => {
	try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
};
const store = (data) => {
	try {
		const raw = typeof data === "string" ? data : JSON.stringify(data);
		if (raw.length > 2e6) throw 0;
		localStorage.setItem(KEY, raw);
		return true;
	} catch {
		toast("Browser storage is full or blocked. Export or delete saved items.");
		return false;
	}
};
const list = (v) => (Array.isArray(v) ? v : []);

/* ---------- Small UI ---------- */

let toastTimer;
function toast(text) {
	const t = $("#toast");
	t.textContent = text;
	// A popover sits above an open dialog. Closing it first puts it on top again.
	t.hidePopover();
	t.showPopover();
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => t.hidePopover(), 3200);
}
async function copy(text, button) {
	try {
		await navigator.clipboard.writeText(text);
		if (button) {
			const was = button.textContent;
			button.textContent = "Copied";
			setTimeout(() => { button.textContent = was; }, 1200);
		}
		toast("Copied to clipboard");
	} catch {
		toast("Copy is unavailable here. Select the text and copy it yourself.");
	}
}
function save(blob, name) {
	const a = document.createElement("a");
	a.href = URL.createObjectURL(blob);
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const saveText = (text, name) => save(new Blob([text], { type: "text/plain;charset=utf-8" }), name);

/** Saves an <img>. SVG results become a crisp PNG when the file name asks for one. */
async function saveImage(img, name) {
	if (!name.endsWith(".png") || !img.src.startsWith("data:image/svg")) return save(await (await fetch(img.src)).blob(), name);
	const c = document.createElement("canvas");
	c.width = c.height = 1024;
	const x = c.getContext("2d");
	x.imageSmoothingEnabled = false;
	x.drawImage(img, 0, 0, 1024, 1024);
	c.toBlob((b) => save(b, name));
}

/* ---------- Fields ---------- */

const fields = () => (tool ? $$("[data-label]", tool) : []);
const isBox = (f) => f.type === "checkbox";
const read = (f) => (isBox(f) ? f.checked : f.value);
function write(f, value) {
	if (isBox(f)) f.checked = value === true || value === "true";
	else f.value = value;
	count(f);
}
function count(f) {
	const o = document.getElementById(`c-${f.name}`);
	if (o) o.textContent = f.type === "range" ? f.value : f.value ? `${f.value.length.toLocaleString()} characters` : "";
	const picker = f.previousElementSibling;
	if (picker?.dataset.mirror && /^#[\da-f]{6}$/i.test(f.value)) picker.value = f.value;
}
const snapshot = () => fields().map((f) => ({ label: f.dataset.label, kind: f.dataset.kind, value: read(f) }));
const firstInput = () => fields().find((f) => f.dataset.kind === "input" && !isBox(f) && f.type !== "hidden");

/** Loads saved fields (matched by label and kind) or plain text into the current tool. */
function fill({ fields: saved, text }) {
	if (saved) {
		const rest = [...saved];
		for (const f of fields()) {
			const i = rest.findIndex((v) => v.label === f.dataset.label && v.kind === f.dataset.kind);
			if (i >= 0) write(f, rest.splice(i, 1)[0].value);
		}
	}
	if (text !== undefined) {
		const f = firstInput();
		if (!f) return toast("This tool has no text input. Your text is unchanged.");
		write(f, text);
	}
	if (tool.dataset.live) run(tool);
	toast("Loaded into the tool. Review the input before running.");
}
/** Fills this tool, or another one after navigation. */
function send(id, what) {
	if (id === toolId) {
		shell.close();
		return fill(what);
	}
	try { sessionStorage.setItem("uutil.pending", JSON.stringify({ id, ...what })); } catch { return toast("This text is too large to hand over. Copy it instead."); }
	location.href = `/tools/${id}`;
}

/* ---------- Runs ---------- */

/** Resolves once the form's WASM island is attached. */
async function ready(form) {
	const root = form.parentNode;
	while (!window.__bwBoot) await new Promise((r) => setTimeout(r, 10));
	if (!root.dataset.bwHydrated && !(await window.__bwBoot(root))) toast("This tool could not load. Check your connection and try again.");
	return !!root.dataset.bwHydrated;
}
const press = (form, button) => (button ? form.requestSubmit(button) : form.requestSubmit());
async function run(form, button) {
	if (form.parentNode.dataset.bwHydrated || (await ready(form))) press(form, button);
}

function hidden(form, name, value) {
	let i = form.elements[name];
	if (!i) {
		i = document.createElement("input");
		i.type = "hidden";
		i.name = name;
		form.firstChild.append(i);
	}
	i.value = value;
}
const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");

function before(e) {
	const form = e.target;
	if (!form.parentNode.dataset.bwIsland) return;
	if (!form.parentNode.dataset.bwHydrated) {
		e.preventDefault();
		e.stopImmediatePropagation();
		return void run(form, e.submitter);
	}
	hidden(form, "_now", Date.now());
	hidden(form, "_tz", Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
	hidden(form, "_loc", navigator.language || "en-US");
	hidden(form, "_seed", hex(64));
	if (form !== tool) {
		hidden(form, "store", localStorage.getItem(KEY) || "");
		hidden(form, "tool", toolId);
		hidden(form, "fields", JSON.stringify(snapshot()));
		hidden(form, "origin", location.origin);
	}
	form.firstChild.firstChild.nodeValue = "";
}

function after(e) {
	const form = e.target;
	const raw = form.firstChild?.firstChild?.nodeValue;
	if (!form.parentNode.dataset.bwIsland || e.defaultPrevented === false) return;
	if (!raw) return void restart(form);
	for (const [name, ...args] of JSON.parse(raw)) effects[name]?.(form, e.submitter, ...args);
}

/** A trapped WASM instance is dead for good: detach it and attach a fresh one. */
async function restart(form) {
	const root = form.parentNode;
	const i = window.__bwIslands.findIndex((h) => h.root === root);
	if (i >= 0) window.__bwIslands.splice(i, 1)[0].unmount();
	form.lastChild.innerHTML = '<p class="note" data-tone="bad" role="alert">This input stopped the tool, so it was restarted. Try a smaller or simpler input.</p>';
	await ready(form);
}

const effects = {
	done(form, button) {
		if (form !== tool) return;
		if (tool.dataset.live) return;
		const s = load();
		if (s.historyEnabled) {
			const entry = { id: hex(16), name: (button || $("button[name=_a]", tool))?.textContent || "Run tool", toolId, created: Date.now(), fields: snapshot() };
			if (JSON.stringify(entry).length < 4e5) store({ ...s, history: [entry, ...list(s.history)].slice(0, 50) });
			else toast("This input is too large to keep in history.");
		}
		if (innerWidth < 900) form.lastChild.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
	},
	need(form, button, what) {
		if (!answers.has(what)) answers.set(what, answer(what));
		hidden(form, `_?${what}`, answers.get(what));
		press(form, button);
	},
	set: (form, _b, key, value) => write(form.elements[key], value),
	shell() {
		for (const t of $$("time[data-ms]", shell)) t.textContent = new Date(+t.dataset.ms).toLocaleString();
	},
	store: (_f, _b, raw) => { if (store(raw)) paintStar(); },
	toast: (_f, _b, text) => toast(text),
	copy: (_f, _b, text) => copy(text),
	save: (_f, _b, name, text) => saveText(text, name),
	fill: (_f, _b, id, raw) => send(id, { fields: JSON.parse(raw) }),
	text: (_f, _b, id, text) => send(id, { text }),
	close: () => shell.close(),
	focus: (_f, _b, selector) => $(selector)?.focus(),
	offline: async () => (await import(shell.dataset.offline)).paint($("#offline")),
};

/** Facts a tool may ask for: `zone:NAME:FROM:TO` and `date:MS:OPTIONS`. */
function answer(what) {
	const [kind, ...rest] = what.split(":");
	try {
		if (kind === "date") return new Intl.DateTimeFormat(navigator.language, JSON.parse(rest.slice(1).join(":"))).format(+rest[0]);
		if (kind === "zone") return zone(rest[0], +rest[1], +rest[2]);
	} catch {}
	return "!";
}
function zone(timeZone, from, to) {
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
	const start = Date.UTC(from, 0, 1) - 864e5 * 2;
	let at = start;
	let cur = offset(at);
	const out = [`-9000000000000000 ${cur} ${label(at)}`];
	for (const end = Date.UTC(to + 1, 0, 3); at < end; at += 864e5 * 14) {
		const next = offset(at + 864e5 * 14);
		if (next === cur) continue;
		let lo = at / 1000;
		let hi = lo + 86400 * 14;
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

/* ---------- Files ---------- */

const TOO_BIG = "Keep files below 1 MB.";
async function readText(file) {
	if (file.size > 1e6) throw TOO_BIG;
	try { return new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()); } catch { throw "Choose a UTF-8 text file."; }
}
const readers = {
	text: ([file]) => readText(file),
	async texts(files) {
		if (files.length > 10) throw "Choose at most 10 files.";
		return JSON.stringify(await Promise.all(files.map(async (f) => {
			try { return { name: f.name, text: await readText(f) }; } catch (e) { return { name: f.name, error: e }; }
		})));
	},
	async dataurl([file]) {
		if (file.size > 5e6) throw "Keep images below 5 MB.";
		return new Promise((ok, no) => {
			const r = new FileReader();
			r.onload = () => ok(r.result);
			r.onerror = () => no("This file could not be read.");
			r.readAsDataURL(file);
		});
	},
	async luma([file]) {
		let bmp;
		try { bmp = await createImageBitmap(file); } catch { throw "Choose an image file."; }
		const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
		const w = Math.max(1, Math.round(bmp.width * k));
		const h = Math.max(1, Math.round(bmp.height * k));
		const c = document.createElement("canvas");
		c.width = w;
		c.height = h;
		const x = c.getContext("2d", { willReadFrequently: true });
		x.fillStyle = "#fff";
		x.fillRect(0, 0, w, h);
		x.drawImage(bmp, 0, 0, w, h);
		const d = x.getImageData(0, 0, w, h).data;
		let s = "";
		for (let i = 0; i < d.length; i += 4) s += String.fromCharCode((d[i] * 54 + d[i + 1] * 183 + d[i + 2] * 19) >> 8);
		return `${w} ${h} ${btoa(s)}`;
	},
};
async function take(input, files) {
	if (!files.length) return;
	try {
		const target = input.dataset.for ? tool.elements[input.dataset.for] : input;
		write(target, await readers[input.dataset.read || "text"]([...files]));
		toast(files.length > 1 ? `Loaded ${files.length} files` : `Loaded ${files[0].name}`);
		if (tool.dataset.live) run(tool);
		else if (input.dataset.for) run(tool, $$("button[name=_a]", tool)[input.dataset.run || 0]);
	} catch (e) {
		toast(typeof e === "string" ? e : "This file could not be read.");
	}
}

/* ---------- Workspace ---------- */

function paintStar() {
	const star = $("[data-do=star]");
	star?.setAttribute("aria-pressed", list(load().favorites).includes(toolId));
}
function open(view, extra = "") {
	const form = $("form", shell);
	hidden(form, "view", view);
	hidden(form, "extra", extra);
	shell.dataset.view = view;
	for (const b of $$(".tabs button", shell)) b.setAttribute("aria-current", b.dataset.view === view);
	if (!shell.open) shell.showModal();
	if (view === "find" || view === "send") {
		form.elements.q.value = "";
		form.elements.q.focus();
	}
	if (view === "paste") form.elements.x.focus();
	run(form);
}

const clicks = {
	copy: (b, block) => copy($("pre", block).textContent, b),
	save: (_b, block) => ($("img", block) ? saveImage($("img", block), block.dataset.file) : saveText($("pre", block).textContent, block.dataset.file)),
	send: (_b, block) => open("send", $("pre", block).textContent),
	open: (b) => open(b.dataset.view),
	close: () => shell.close(),
	star() {
		const s = load();
		const f = list(s.favorites);
		if (store({ ...s, favorites: f.includes(toolId) ? f.filter((x) => x !== toolId) : [...f, toolId].slice(-100) })) paintStar();
	},
	theme() {
		const root = document.documentElement;
		const next = root.dataset.theme === "light" ? "dark" : "light";
		root.dataset.theme = next;
		try { localStorage.setItem("uutil.theme.mode", `github-${next}`); } catch {}
	},
	select(b) {
		const f = tool.elements[b.dataset.field];
		f.focus();
		f.setSelectionRange(+b.dataset.from, +b.dataset.to);
	},
	set(b) {
		write(tool.elements[b.dataset.field], b.dataset.value);
		run(tool);
	},
	example() {
		tool.reset();
		const first = firstInput();
		if (tool.dataset.example && first) write(first, tool.dataset.example);
		for (const f of fields()) count(f);
		if (tool.dataset.live) run(tool);
		else toast("Example restored.");
	},
	clear() {
		for (const f of fields()) if (f.dataset.kind === "input") write(f, "");
		if (tool.dataset.live) run(tool);
		firstInput()?.focus();
	},
	async paste() {
		try {
			const f = $("form", shell).elements.x;
			f.value = (await navigator.clipboard.readText()).slice(0, 1e5);
			run(f.form);
		} catch {
			toast("Clipboard reading is unavailable. Paste into the box instead.");
		}
	},
};

/* ---------- Events ---------- */

addEventListener("submit", before, true);
addEventListener("submit", after);
addEventListener("click", (e) => {
	const b = e.target.closest?.("[data-do]");
	if (b) clicks[b.dataset.do]?.(b, b.closest(".block"));
	else if (e.target === shell) shell.close();
});
let typing;
addEventListener("input", (e) => {
	const f = e.target;
	if (f.dataset.label) count(f);
	if (f.dataset.mirror) write(f.form.elements[f.dataset.mirror], f.value);
	const form = f.form;
	if (!form?.dataset.live || f.type === "file" || e.isComposing || f.dataset.quiet !== undefined) return;
	clearTimeout(typing);
	if ((f.value?.length || 0) < 2e4) run(form);
	else typing = setTimeout(() => run(form), 200);
});
addEventListener("change", (e) => {
	const f = e.target;
	if (f.type === "file") {
		take(f, f.files);
		f.value = "";
	}
});
for (const type of ["dragover", "dragleave", "drop"]) {
	addEventListener(type, (e) => {
		const f = e.target.closest?.("textarea[data-label],.file");
		if (!f || !e.dataTransfer?.types.includes("Files")) return;
		e.preventDefault();
		f.classList.toggle("over", type === "dragover");
		if (type !== "drop") return;
		const input = $("input[type=file]", f) || f;
		if (e.dataTransfer.files.length > 1 && input.dataset.read !== "texts") toast("Drop one file here, or use Batch files for several.");
		else take(input, e.dataTransfer.files);
	});
}
addEventListener("keydown", (e) => {
	const mod = e.metaKey || e.ctrlKey;
	if (mod && e.key.toLowerCase() === "k") {
		e.preventDefault();
		open("find");
	} else if (mod && e.key === "Enter" && !shell.open && tool) {
		e.preventDefault();
		run(tool, $("button[name=_a]", tool));
	} else if (e.key === "/" && !mod && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) {
		e.preventDefault();
		open("find");
	} else if (shell.open && /^(find|send)$/.test(shell.dataset.view)) {
		const items = $$(".hits a,.hits button", shell);
		const at = items.indexOf(document.activeElement);
		if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			e.preventDefault();
			(items[at + (e.key === "ArrowDown" ? 1 : -1)] || (at > 0 ? items[0] : $("form", shell).elements.q)).focus();
		} else if (e.key === "Enter" && e.target.name === "q") {
			e.preventDefault();
			items[0]?.click();
		}
	}
});
// Kept for the offline panel, which loads later than this event fires.
addEventListener("beforeinstallprompt", (e) => {
	e.preventDefault();
	window.installPrompt = e;
});
addEventListener("storage", (e) => { if (e.key === KEY) paintStar(); });
addEventListener("hashchange", recipe);

/* ---------- Start ---------- */

function recipe() {
	if (!location.hash.startsWith("#recipe=")) return;
	try {
		if (location.hash.length > 1e5) throw 0;
		const r = JSON.parse(decodeURIComponent(location.hash.slice(8)));
		if (r.version !== 1 || !/^[a-z0-9-]+$/.test(r.toolId) || !Array.isArray(r.fields)) throw 0;
		if (r.toolId !== toolId) location.replace(`/tools/${r.toolId}${location.hash}`);
		else fill({ fields: r.fields.filter((f) => typeof f?.label === "string" && /^(string|boolean)$/.test(typeof f.value)) });
	} catch {
		toast("This recipe link is damaged or from another version.");
	}
}

function start() {
	const s = load();
	if (s.historyEnabled) s.history = list(s.history).filter((r) => Date.now() - r?.created < (s.retention || 7) * 864e5);
	if (!tool) {
		// The home page offers recent and favourite tools by reusing its own links.
		const ids = [...new Set([...list(s.favorites), ...list(s.recent)])].slice(0, 12);
		const links = ids.map((id) => $(`.bin a[href="/tools/${CSS.escape(id)}"]`)?.closest("li").cloneNode(true)).filter(Boolean);
		if (links.length) {
			$("#yours ul").append(...links);
			$("#yours").hidden = false;
		}
		return recipe();
	}
	store({ ...s, recent: [toolId, ...list(s.recent).filter((x) => x !== toolId)].slice(0, 12) });
	paintStar();
	for (const f of fields()) count(f);

	const q = new URLSearchParams(location.search);
	const inputs = ["input", "input2", "input3", "input4", "input5", "input6"].filter((k) => q.has(k)).map((k) => q.get(k));
	if (!inputs.length && q.has("inputs")) {
		try { inputs.push(...list(JSON.parse(q.get("inputs"))).filter((v) => typeof v === "string")); } catch {}
	}
	const slots = fields().filter((f) => /^(TEXTAREA|INPUT)$/.test(f.tagName) && !/^(checkbox|hidden|range)$/.test(f.type));
	inputs.forEach((v, i) => { if (slots[i]) write(slots[i], v); });
	const name = q.get("action")?.trim().toLowerCase().replace(/\s+/g, " ");
	const auto = q.get("autorun") ?? q.get("run");
	const wanted = auto === null ? inputs.length || name : !/^(0|false|no|off)$/i.test(auto.trim());

	let pending;
	try {
		pending = JSON.parse(sessionStorage.getItem("uutil.pending"));
		sessionStorage.removeItem("uutil.pending");
	} catch {}
	if (pending?.id === toolId) fill(pending);
	recipe();

	const buttons = $$("button[name=_a]", tool);
	const chosen = name ? buttons.find((b) => b.textContent.trim().toLowerCase() === name) : buttons[0];
	if (wanted && (inputs.length || name) && (chosen || tool.dataset.live)) run(tool, chosen);
	else if (tool.dataset.live) run(tool);
	else (window.requestIdleCallback || setTimeout)(() => ready(tool));
}
start();
if (navigator.serviceWorker?.controller) navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
