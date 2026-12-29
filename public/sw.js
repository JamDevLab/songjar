// Caches the app shell only. Songs live in IndexedDB, lists and downloads always come from the server.
// The server replaces the version with a hash of all app files, so every change installs a new cache.
const VERSION = "__VERSION__";
const CACHE = `shell-${VERSION}`;
const SHELL = [
  "/", "/style.css", "/app.js", "/store.js", "/player.js", "/favorites.js", "/motion.js", "/controls.js", "/downloads.js", "/source.js", "/view.js", "/update.js", "/sort.js", "/search.js", "/keyboard.js", "/tabs.js", "/theme.js", "/swipe.js", "/remove.js", "/rename.js", "/undo.js", "/length.js", "/details.js", "/transfer.js", "/login.js", "/api.js", "/i18n.js", "/de.js", "/messages.js",
  "/manifest.webmanifest", "/manifest.de.webmanifest", "/icon.svg", "/icon-180.png", "/icon-512.png",
];

self.addEventListener("install", (event) => {
  const files = SHELL.map((path) => new Request(path, { cache: "reload" }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(files)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

// The page decides when to switch, so an update never interrupts a song.
self.addEventListener("message", (event) => {
  if (event.data === "activate") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { pathname, origin } = new URL(event.request.url);
  if (event.request.method !== "GET" || origin !== self.location.origin || !SHELL.includes(pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(pathname)) ?? fetch(event.request);
  })());
});
