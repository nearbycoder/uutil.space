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
let again = false;
/** Which favorite in the top list a press removed, or -1. */
let row = -1;

/* ---------- Storage ---------- */

/** The saved text, or nothing when the browser blocks storage. */
const stored = () => {
	try { return localStorage.getItem(KEY) || ""; } catch { return ""; }
};
const load = () => {
	try { return JSON.parse(stored()) || {}; } catch { return {}; }
};
const store = (data, quiet) => {
	try {
		const raw = typeof data === "string" ? data : JSON.stringify(data);
		if (raw.length > 2e6) throw 0;
		localStorage.setItem(KEY, raw);
		return true;
	} catch {
		if (!quiet) toast("Browser storage is full or blocked. Export or delete saved items.");
		return false;
	}
};
const list = (v) => (Array.isArray(v) ? v : []);

/* ---------- Small UI ---------- */

/** Tells screen readers what changed. An open dialog hides everything outside it from them. */
const say = (text, form = $("form", shell)) => { form.parentNode.nextElementSibling.textContent = text; };
let toastTimer;
function toast(text) {
	if (shell.open) say(text);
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
	if (!/\.(png|svg)$/.test(name)) name = `image.${/^data:image\/([a-z]+)/.exec(img.src)?.[1] || "png"}`;
	if (!name.endsWith(".png") || !img.src.startsWith("data:image/svg")) return Object.assign(document.createElement("a"), { href: img.src, download: name }).click();
	const c = document.createElement("canvas");
	const size = img.naturalWidth * 3;
	c.width = c.height = size;
	const x = c.getContext("2d");
	x.imageSmoothingEnabled = false;
	x.drawImage(img, 0, 0, size, size);
	c.toBlob((b) => save(b, name));
}

/* ---------- Fields ---------- */

const fields = () => (tool ? $$("[data-label]", tool) : []);
const isBox = (f) => f.type === "checkbox";
const read = (f) => (isBox(f) ? f.checked : f.value);
function write(f, value) {
	if (isBox(f)) f.checked = value === true || value === "true";
	else if (f.tagName === "SELECT" && ![...f.options].some((o) => o.value === value)) return;
	else f.value = value;
	count(f);
}
/** The web font falls back letter by letter, which makes typing in long non-Latin text slow. */
const plain = (el, text) => { el.style.fontFamily = text.length > 1e4 && /[^\0-\x7f]/.test(text) ? "monospace" : ""; };
function count(f) {
	if (f.tagName === "TEXTAREA") plain(f, f.value);
	const o = document.getElementById(`c-${f.name}`);
	if (o) o.textContent = f.type === "range" ? f.value : f.value ? `${f.value.length.toLocaleString()} characters` : "";
	const picker = f.previousElementSibling;
	if (!picker?.dataset.mirror || !CSS.supports("color", f.value)) return;
	// A canvas turns any CSS color into #rrggbb, the only form a picker takes.
	const x = document.createElement("canvas").getContext("2d");
	x.fillStyle = f.value;
	if (x.fillStyle[0] === "#") picker.value = x.fillStyle;
}
/** What presets, history and links hold: never a password or key. */
const snapshot = () => fields().filter((f) => f.dataset.secret === undefined).map((f) => ({ label: f.dataset.label, kind: f.dataset.kind, value: read(f) }));
const firstInput = () => {
	const all = fields().filter((f) => f.dataset.kind === "input" && !isBox(f) && f.type !== "hidden");
	return all.find((f) => f.tagName === "TEXTAREA") || all[0];
};

/** Loads saved fields (matched by label and kind) or plain text into the current tool. */
function fill({ fields: saved, text }) {
	if (saved) {
		const rest = [...saved];
		for (const f of fields()) {
			const i = rest.findIndex((v) => v.label === f.dataset.label && v.kind === f.dataset.kind && (typeof v.value === "boolean") === isBox(f));
			if (i >= 0) write(f, rest.splice(i, 1)[0].value);
		}
		if (rest.length === saved.length) return toast("None of the saved fields fit this tool, so nothing was loaded.");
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

const NO_LOAD = "This tool could not load. Check your connection and try again.";
/** Resolves once the form's WASM island is attached. */
async function ready(form) {
	const root = form.parentNode;
	if (!window.__bwBoot && shell.dataset.boot) {
		// Pages without a tool start without the runtime. Fetch both files at once.
		fetch(root.dataset.bwSrc).catch(() => {});
		try { await import(shell.dataset.boot); } catch { return false; }
	}
	for (let n = 0; !window.__bwBoot; n++) {
		if (n > 1500) return false;
		await new Promise((r) => setTimeout(r, 10));
	}
	if (!root.dataset.bwHydrated) await window.__bwBoot(root);
	return !!root.dataset.bwHydrated;
}
const press = (form, button) => (button ? form.requestSubmit(button) : form.requestSubmit());
async function run(form, button) {
	if (!form.parentNode.dataset.bwHydrated) {
		const note = (attributes, text) => { form.lastChild.innerHTML = `<p class="note" ${attributes}>${text}</p>`; };
		// Only a slow connection gets to see this.
		const slow = setTimeout(note, 250, 'role="status"', "Loading…");
		const loaded = await ready(form);
		clearTimeout(slow);
		if (!loaded) return note('data-tone="bad" role="alert"', NO_LOAD);
	}
	press(form, button);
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
	// A tool that asked for a fact runs again with the same clock and random bytes.
	if (!again) {
		// Large or numerous answers would slow down every later run.
		const old = $$('input[name^="_?"]', form);
		for (const i of old) if (old.length > 40 || i.value.length > 1e5) i.remove();
		hidden(form, "_now", Date.now());
		hidden(form, "_seed", hex(64));
	}
	again = false;
	hidden(form, "_tz", Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
	hidden(form, "_loc", navigator.language || "en-US");
	if (form !== tool) {
		row = $$("[data-stars] button", form).indexOf(e.submitter);
		hidden(form, "store", stored());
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
	const todo = JSON.parse(raw);
	// The HTML parser drops NUL characters, so results mark them.
	for (const n of $$("wbr", form.lastChild)) n.replaceWith("\0");
	for (const n of $$("pre", form.lastChild)) plain(n, n.textContent);
	// A chosen file is used once; the next click works on the other fields.
	if (todo[0]?.[0] !== "need") for (const f of $$(".file input[name]", form)) f.value = "";
	for (const [name, ...args] of todo) effects[name]?.(form, e.submitter, ...args);
}

/** A trapped WASM instance is dead for good: detach it and attach a fresh one. */
async function restart(form) {
	const root = form.parentNode;
	const i = window.__bwIslands.findIndex((h) => h.root === root);
	if (i >= 0) window.__bwIslands.splice(i, 1)[0].unmount();
	form.lastChild.innerHTML = '<p class="note" data-tone="bad" role="alert">This input stopped the tool, so it was restarted. Try a smaller or simpler input.</p>';
	await ready(form);
}

/** Adds a finished run to the history, when the visitor turned it on. Failed runs count too. */
function remember(button) {
	delete tool.lastChild.dataset.stale;
	const s = load();
	if (tool.dataset.live || !s.historyEnabled) return;
	const entry = { id: hex(16), name: (button || $("button[name=_a]", tool))?.textContent || "Run tool", toolId, created: Date.now(), fields: snapshot() };
	if (entry.fields.some((f) => f.value.length > 1e5) || JSON.stringify(entry).length > 4e5) toast("This input is too large to keep in history.");
	else store({ ...s, history: [entry, ...list(s.history)].slice(0, 50) });
}

const effects = {
	fail: (form, button) => { if (form === tool) remember(button); },
	done(form, button) {
		if (form !== tool) return;
		remember(button);
		say($(".block small,.note", tool.lastChild)?.textContent || "Result updated", tool);
		if (tool.dataset.live) return;
		const top = form.lastChild.getBoundingClientRect().top;
		if (top > innerHeight - 180 || top < 0) form.lastChild.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
	},
	async need(form, button, what) {
		let a = answers.get(what);
		if (a === undefined) {
			const m = await extra().catch(() => {});
			if (!m) return toast(NO_LOAD);
			a = m.answer(what);
			if (answers.size > 200) answers.clear();
			if (a.length < 1e5) answers.set(what, a);
		}
		hidden(form, `_?${what}`, a);
		// Browsers ignore a submit that starts inside another one.
		await new Promise((r) => setTimeout(r));
		again = true;
		press(form, button);
	},
	set: (form, _b, key, value) => write(form.elements[key], value),
	shell(form, button) {
		const asked = { find: "q", send: "q", paste: "x" }[shell.dataset.view];
		if (asked && form.elements[asked].value) say(`${$$(".hits a,.hits>button", form).length} matching tools`);
		for (const t of $$("time[data-ms]", shell)) t.textContent = new Date(+t.dataset.ms).toLocaleString();
		// The panel was redrawn; keep the keyboard where it was.
		const stars = $$("[data-stars] button", form);
		if (row >= 0) (stars[row] || stars.at(-1) || form.elements.q).focus();
		else if (button && !shell.contains(document.activeElement)) ($$("button[name=_a]", shell).findLast((b) => b.value.replace("unstar", "star") === button.value.replace("unstar", "star")) || $(".result :is(input:not([type=hidden]),button,a)", shell))?.focus();
	},
	store: (_f, _b, raw) => { if (store(raw)) paintStar(); },
	toast: (_f, _b, text) => toast(text),
	copy: (_f, _b, text) => copy(text),
	save: (_f, _b, name, text) => saveText(text, name),
	fill: (_f, _b, id, raw) => send(id, { fields: JSON.parse(raw) }),
	text: (_f, _b, id, text) => send(id, { text }),
	close: () => shell.close(),
	focus: (_f, _b, selector) => $(selector)?.focus(),
	offline: () => import(shell.dataset.offline).then((m) => m.paint($("#offline")), () => toast(NO_LOAD)),
};

/* ---------- Files ---------- */

const TOO_BIG = "Keep files below 1 MB.";
async function readText(file) {
	if (file.size > 1e6) throw TOO_BIG;
	try { return new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()); } catch { throw "Choose a UTF-8 text file."; }
}
/** Rarely needed: file formats and facts only the browser knows. */
const extra = () => import(shell.dataset.extra);
const readers = {
	text: ([file]) => readText(file),
};
async function take(input, chosen) {
	// Copied at once: the list empties when the input is reset.
	const files = [...chosen];
	if (!files.length) return;
	try {
		const target = input.dataset.for ? tool.elements[input.dataset.for] : input;
		write(target, await ({ ...readers, ...(input.dataset.read && (await extra()).readers) })[input.dataset.read || "text"](files, readText));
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
	say("");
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
	/** Copies fields: `data-from` holds `key:Name`, or several of them. */
	grab(b) {
		const from = b.dataset.from.split(" ").map((x) => x.split(":"));
		const text = from.map(([key]) => tool.elements[key].value);
		copy(from.length > 1 ? from.map(([, name], i) => `--- ${name} ---\n${text[i]}`).join("\n\n") : text[0], b);
	},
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
		$("[name=theme-color]").content = next === "light" ? "#f4f1ea" : "#0a0a0a";
		try { localStorage.setItem("uutil.theme.mode", `github-${next}`); } catch {}
	},
	reveal(b) {
		const f = b.previousElementSibling;
		const show = f.type === "password";
		f.type = show ? "text" : "password";
		b.textContent = show ? "hide" : "show";
	},
	select(b) {
		const f = tool.elements[b.dataset.field];
		f.focus();
		f.setSelectionRange(+b.dataset.from, +b.dataset.to);
	},
	set(b) {
		write(tool.elements[b.dataset.field], b.dataset.value);
		run(tool);
		// The result was redrawn; keep the keyboard where it was.
		$$("[data-do=set]", tool).find((x) => x.dataset.value === b.dataset.value)?.focus();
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
function typed(e) {
	const f = e.target;
	// A chosen file starts its own run, or is refused and changes nothing.
	if (f.type === "file") return;
	if (f.dataset.label) count(f);
	if (f.dataset.mirror) write(f.form.elements[f.dataset.mirror], f.value);
	const form = f.form;
	if (form === tool && form) tool.lastChild.dataset.stale = "";
	if (!form?.dataset.live || e.isComposing || f.dataset.quiet !== undefined) return;
	clearTimeout(typing);
	if ((f.value?.length || 0) < 2e4) run(form);
	else typing = setTimeout(() => run(form), 200);
}
addEventListener("input", typed);
// Chrome sends its last `input` before an input method has finished.
addEventListener("compositionend", typed);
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
	} else if (mod && e.key === "Enter" && !shell.open && toolId) {
		e.preventDefault();
		run(tool, $("button[name=_a]", tool));
	} else if (e.key === "/" && !mod && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) {
		e.preventDefault();
		open("find");
	} else if (shell.open && /^(find|send)$/.test(shell.dataset.view)) {
		const items = $$(".hits a,.hits>button", shell);
		// From a star the keys go on from its row.
		const on = document.activeElement;
		const at = items.findIndex((x) => x === on || (on.matches(".hits>div>button") && x.parentNode === on.parentNode));
		if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			e.preventDefault();
			((e.key === "ArrowDown" ? items[at + 1] || items[0] : at ? items.at(Math.max(at, 0) - 1) : null) || $("form", shell).elements.q).focus();
		} else if (at >= 0 && (e.key === "Home" || e.key === "End")) {
			e.preventDefault();
			items.at(e.key === "Home" ? 0 : -1).focus();
		} else if (e.key === "Enter" && e.target.name === "q" && !e.isComposing) {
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
	const q = new URLSearchParams(location.search);
	if (!tool) {
		// Links from before the tools had their own pages.
		if (location.pathname === "/" && ["input", "inputs", "action"].some((k) => q.has(k))) return location.replace(`/tools/unix-time-converter${location.search}${location.hash}`);
		// The home page offers recent and favourite tools by reusing its own links.
		const ids = [...new Set([...list(s.favorites), ...list(s.recent)])].slice(0, 12);
		const links = ids.map((id) => $(`.bin a[href="/tools/${CSS.escape(id)}"]`)?.closest("li").cloneNode(true)).filter(Boolean);
		if (links.length) {
			$("#yours ul").append(...links);
			$("#yours").hidden = false;
		}
		return recipe();
	}
	if (toolId) store({ ...s, recent: [toolId, ...list(s.recent).filter((x) => x !== toolId)].slice(0, 12) }, true);
	paintStar();
	for (const f of fields()) count(f);

	const inputs = ["input", "input2", "input3", "input4", "input5", "input6"].filter((k) => q.has(k)).map((k) => q.get(k));
	if (!inputs.length && q.has("inputs")) {
		try { inputs.push(...list(JSON.parse(q.get("inputs"))).filter((v) => typeof v === "string")); } catch {}
	}
	const slots = fields().filter((f) => /^(TEXTAREA|INPUT)$/.test(f.tagName) && !/^(checkbox|hidden|range)$/.test(f.type));
	inputs.forEach((v, i) => { if (slots[i]) write(slots[i], v); });
	const name = q.get("action")?.trim().toLowerCase().replace(/\s+/g, " ").replace(/^run-tool$/, "run tool");
	const auto = q.get("autorun") ?? q.get("run");
	const wanted = auto === null ? inputs.length : !/^(0|false|no|off)$/i.test(auto.trim());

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
// Its preview lists the next runs from now on.
if (toolId === "cron-builder") setInterval(() => { if (!document.hidden && getSelection().isCollapsed) run(tool); }, 6e4);
if (navigator.serviceWorker?.controller) navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
