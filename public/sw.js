// The installed app's helper. It keeps two things on the device: the "no internet" page, and the Break games (the /play page
// with its scripts and styles), so they can be played without internet. Pages with your records are never stored, so nothing
// private stays behind and every page is always up to date.
const CACHE = "my-hub-offline-v2";
const GAMES_CACHE = "my-hub-offline-games";
const OFFLINE = "/offline.html";
const PLAY = "/play";

/** Stores the games page and every script and style it names. The old copy is replaced only once the new one is complete. */
async function keepGames() {
  const page = await fetch(PLAY, { cache: "reload", credentials: "omit" });
  if (!page.ok || page.redirected) return;
  const html = await page.clone().text();
  const files = [...new Set(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) ?? [])];
  const cache = await caches.open(GAMES_CACHE);
  const kept = new Set((await cache.keys()).map((r) => new URL(r.url).pathname + new URL(r.url).search));
  await cache.addAll(files.filter((f) => !kept.has(f)));
  await cache.put(PLAY, page);
  await Promise.all([...kept].filter((f) => f !== PLAY && !files.includes(f)).map((f) => cache.delete(f)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(OFFLINE, { cache: "reload" })))
      // The games are a bonus: without them the helper still starts.
      .then(() => keepGames().catch(() => {}))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("my-hub-offline-") && k !== CACHE && k !== GAMES_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The Break page asks for this when it opens, so the kept games follow the latest version.
self.addEventListener("message", (event) => {
  if (event.data === "keep-games") event.waitUntil(keepGames().catch(() => {}));
});

/** With no internet: the games for Break, the "no internet" page for everything else. */
async function withoutInternet(path) {
  const games = await caches.match(PLAY);
  if (path === PLAY && games) return games;
  if (path === "/break" && games) return Response.redirect(PLAY, 302);
  return (await caches.match(OFFLINE)) ?? Response.error();
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(fetch(request).catch(() => withoutInternet(url.pathname)));
  // The games' scripts and styles come from the device only when the network cannot give them. Everything else (saving,
  // pictures, records) goes straight to the network.
  else if (url.pathname.startsWith("/_next/static/")) event.respondWith(fetch(request).catch(async () => (await caches.match(request)) ?? Response.error()));
});
