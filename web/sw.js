// Offline mode. The build fills in CACHE, FILES and ROUTES. Nothing a person types is ever stored.
const CACHE = "uutil-offline-{{hash}}";
const FILES = {{files}};
const ROUTES = {{routes}};
self.addEventListener("install", (event) => {
	event.waitUntil((async () => {
		const cache = await caches.open(CACHE);
		const all = [...FILES, ...ROUTES];
		try {
			// A few at a time, so preparing offline mode does not flood the server.
			for (let i = 0; i < all.length; i += 8) {
				await Promise.all(all.slice(i, i + 8).map(async (url) => {
					const response = await fetch(new Request(url, { credentials: "omit", cache: "no-cache" }));
					if (!response.ok) throw new Error(`Offline download failed: ${url}`);
					await cache.put(url, response);
				}));
			}
		} catch (error) {
			await caches.delete(CACHE);
			throw error;
		}
	})());
});
self.addEventListener("activate", (event) => {
	event.waitUntil((async () => {
		for (const name of await caches.keys()) if (name.startsWith("uutil-offline-") && name !== CACHE) await caches.delete(name);
		await self.clients.claim();
	})());
});
self.addEventListener("message", (event) => { if (event.data === "ACTIVATE_UPDATE") self.skipWaiting(); });
self.addEventListener("fetch", (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (request.method !== "GET" || url.origin !== location.origin) return;
	const saved = () => caches.open(CACHE).then((cache) => cache.match(url.pathname, { ignoreVary: true }));
	if (ROUTES.includes(url.pathname)) {
		// Pages come from the network first, so a new release shows at once.
		event.respondWith(fetch(request).catch(async () => (await saved()) ?? new Response("This page is not available offline.", { status: 503, headers: { "Content-Type": "text/plain" } })));
	} else if (FILES.includes(url.pathname)) {
		event.respondWith(saved().then((hit) => hit ?? fetch(request)));
	}
});
