"use strict";

// The deploy replaces this placeholder, so each release gets one complete cache and versions never mix.
const CACHE = "map-maker-__VERSION__";

self.addEventListener("install", (event) => event.waitUntil((async () => {
  const [page, css] = await Promise.all(["./", "styles.css"].map(async (path) => (await fetch(path, { cache: "reload" })).text()));
  const files = [...(page + css).matchAll(/(?:src=|href=|url\()"((?:src|assets)\/[^"]+|styles\.css)"/g)].map((match) => match[1]);
  const cache = await caches.open(CACHE);
  // Barangay shapes stay online-only: they are too large to store without asking.
  await cache.addAll([...new Set(["./", ...files, "src/data-import-worker.js", "src/csv.js", "assets/vendor/xlsx-0.20.3.min.js", "assets/data/statistics.json", "data/source_metadata.json", "data/generated/admin.json", "data/generated/barangays/index.json"])].map((path) => new Request(path, { cache: "reload" })));
})()));

self.addEventListener("activate", (event) => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith("map-maker-") && name !== CACHE) await caches.delete(name);
})()));

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(event.request, { ignoreSearch: event.request.mode === "navigate" })).then((saved) => saved || fetch(event.request)));
});
