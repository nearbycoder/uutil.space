// The offline panel: downloads every page and bundle through the service worker, on request only.

const sw = navigator.serviceWorker;
let box;
let busy = false;
let reloading = false;
let status = "";

async function paint(target = box) {
	box = target;
	const reg = await sw?.getRegistration("/").catch(() => {});
	const on = !!(reg?.active || reg?.waiting);
	if (!status) status = on ? "Every tool is ready for offline use." : "Offline mode is off.";
	const button = (label, action, main) => {
		const b = document.createElement("button");
		b.type = "button";
		b.textContent = label;
		b.className = main ? "stamp" : "ghost";
		b.disabled = busy;
		b.onclick = action;
		return b;
	};
	const say = (text) => Object.assign(document.createElement("p"), { className: "note", textContent: text });
	const acts = document.createElement("div");
	acts.className = "acts";
	acts.append(button(busy ? "Downloading…" : on ? "Check for updates" : "Turn on offline mode", enable, true));
	if (window.installPrompt) acts.append(button("Install app", install));
	if (reg?.waiting) acts.append(button("Update and reload", () => { reloading = true; reg.waiting.postMessage("ACTIVATE_UPDATE"); }));
	if (on) acts.append(button("Turn off offline mode", disable));
	const now = say(`${navigator.onLine ? "Online" : "Offline"} · ${status}`);
	now.setAttribute("role", "status");
	box.replaceChildren(
		now,
		acts,
		say("Turning it on downloads the pages and code of every tool, never what you type. Your browser may clear the files when space runs low."),
		say("To install the app, use your browser's menu and choose Install app or Add to Home Screen. On iPhone or iPad, use Safari's Share menu."),
	);
}

async function enable() {
	if (!sw) {
		status = "This browser does not support offline mode.";
		return paint();
	}
	busy = true;
	status = "Downloading. Keep this tab open…";
	paint();
	try {
		const reg = await sw.register("/sw.js", { scope: "/", updateViaCache: "none" });
		await reg.update().catch(() => {});
		await settled(reg);
		status = reg.waiting ? "An update is ready." : "Every tool is ready for offline use.";
	} catch (e) {
		status = e.message;
	}
	busy = false;
	paint();
}

/** Waits for a worker that is still installing. */
function settled(reg) {
	const worker = reg.installing;
	if (!worker) return Promise.resolve();
	return new Promise((ok, no) => {
		const timer = setTimeout(() => no(new Error("The download took too long. Check your connection and try again.")), 120000);
		const check = () => {
			if (worker.state === "installing") return;
			clearTimeout(timer);
			if (worker.state === "redundant") no(new Error("The download failed. Check your connection and free storage, then try again."));
			else ok();
		};
		worker.addEventListener("statechange", check);
		check();
	});
}

async function disable() {
	try {
		await (await sw.getRegistration("/"))?.unregister();
		for (const key of await caches.keys()) if (key.startsWith("uutil-offline-")) await caches.delete(key);
		status = "Offline mode is off. Saved items are unchanged.";
	} catch {
		status = "Offline mode could not be turned off. Try your browser's site settings.";
	}
	paint();
}

async function install() {
	const prompt = window.installPrompt;
	window.installPrompt = null;
	try { await prompt.prompt(); } catch { status = "Installing is unavailable here. Use your browser's menu."; }
	paint();
}

for (const type of ["online", "offline"]) addEventListener(type, () => box?.isConnected && paint());
sw?.addEventListener("controllerchange", () => reloading && location.reload());

export { paint };
