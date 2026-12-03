const CACHE_NAME = "snowbrawl-pwa-v2";

const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/style.css",
  "/site.webmanifest",
  "/favicon.ico",
  "/apple-touch-icon.png",
  "/assets/icons/favicon-16x16.png",
  "/assets/icons/favicon-32x32.png",
  "/assets/icons/apple-touch-icon.png",
  "/assets/icons/apple-touch-icon-152x152.png",
  "/assets/icons/apple-touch-icon-167x167.png",
  "/assets/icons/icon-192x192.png",
  "/assets/icons/icon-512x512.png",
  "/assets/icons/icon-512x512-maskable.png",
  "/src/main.js",
  "/src/viewport.js",
  "/src/constants.js",
  "/src/sprites.js",
  "/src/animator.js",
  "/src/audio.js",
  "/src/input.js",
  "/src/engine.js",
  "/src/renderer.js",
  "/assets/sprites/bg_yard.png",
  "/assets/sprites/title_art.png",
  "/assets/sprites/player_brian.png",
  "/assets/sprites/enemy_kid.png",
  "/assets/sprites/enemy_speedy.png",
  "/assets/sprites/enemy_bully.png",
  "/assets/sprites/boss_snowplow.png",
  "/assets/sprites/struct_wall.png",
  "/assets/sprites/struct_wall_damaged.png",
  "/assets/sprites/struct_snowman.png",
  "/assets/sprites/struct_catapult.png",
  "/assets/sprites/struct_trap.png",
  "/assets/sprites/prop_pine.png",
  "/assets/sprites/pickup_cocoa.png",
  "/assets/sprites/pickup_goldrock.png",
  "/assets/sprites/proj_rockball.png",
  "/assets/sprites/ui_heart.png",
  "/assets/sprites/sheets/manifest.json",
  "/assets/sprites/sheets/player_brian_sheet.png",
  "/assets/sprites/sheets/enemy_kid_sheet.png",
  "/assets/sprites/sheets/enemy_speedy_sheet.png",
  "/assets/sprites/sheets/enemy_bully_sheet.png",
  "/assets/sprites/sheets/boss_snowplow_sheet.png",
  "/assets/sprites/sheets/struct_catapult_sheet.png",
  "/assets/sprites/sheets/struct_snowman_sheet.png",
  "/assets/sprites/sheets/struct_trap_sheet.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const isStaticMedia =
    url.pathname.startsWith("/assets/") ||
    url.pathname.endsWith(".png") ||
    url.pathname.endsWith(".ico");

  if (isStaticMedia) {
    // Cache-first for sprites & icons, refreshing cache in background if missing
    event.respondWith(
      caches.match(event.request, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // Network-first for HTML/JS/CSS/manifest so deploys appear immediately, with offline fallback
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }).then((m) => m || caches.match("/index.html")))
  );
});
