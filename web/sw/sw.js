/*
 * Palate Passport's service worker. Generated per build (see vite.config.ts): the version and
 * precache list are baked in, so every deploy installs a new worker and clears the last one's
 * files — a hand-maintained version string is how installed apps get stuck on stale code.
 *
 *   /assets/* (content-hashed)       cache-first, kept until the next deploy
 *   app pages (navigations)          network-first; the app shell from cache when offline
 *   /api/catalog, /areas, /metros    network-first with a cached fallback (public reference data)
 *   every other /api request         straight to the network, never cached — passports,
 *                                    journals and photos are private and must be current
 *   other origins (photos, tiles)    left to the browser
 *
 * Stamps made offline don't need the worker: they queue in the page's outbox and replay
 * idempotently when the connection returns.
 */

const VERSION = "__VERSION__"
const PRECACHE = __PRECACHE__
const STATIC = `pp-${VERSION}-static`
const SHELL = `pp-${VERSION}-shell`
const DATA = "pp-reference-data"
const SHELL_URL = "/index.html"
const NAVIGATION_TIMEOUT_MS = 4000

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL)
      const res = await fetch(SHELL_URL, { cache: "reload" })
      if (res.ok) await shell.put(SHELL_URL, res)
      const assets = await caches.open(STATIC)
      // Bypass the HTTP cache so a new deploy really does get its own files.
      await Promise.all(PRECACHE.map((url) => fetch(url, { cache: "reload" }).then((r) => r.ok && assets.put(url, r)).catch(() => {})))
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = [STATIC, SHELL, DATA]
      for (const key of await caches.keys()) if (key.startsWith("pp-") && !keep.includes(key)) await caches.delete(key)
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => {})
      await self.clients.claim()
    })(),
  )
})

async function cacheFirst(request) {
  const cache = await caches.open(STATIC)
  const hit = await cache.match(request)
  if (hit) return hit
  const res = await fetch(request)
  if (res.ok && res.type === "basic") cache.put(request, res.clone()).catch(() => {})
  return res
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName)
  try {
    const res = await fetch(request)
    if (res.ok) cache.put(request, res.clone()).catch(() => {})
    return res
  } catch (e) {
    const hit = await cache.match(request)
    if (hit) return hit
    throw e
  }
}

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))
}

async function navigate(event) {
  const shell = await caches.open(SHELL)
  try {
    const network = (async () => (await event.preloadResponse) || fetch(event.request))()
    const res = await Promise.race([network, timeout(NAVIGATION_TIMEOUT_MS)])
    // Every route is the same single-page shell; keep the newest copy for offline launches.
    if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) shell.put(SHELL_URL, res.clone()).catch(() => {})
    return res
  } catch {
    return (await shell.match(SHELL_URL)) || new Response("You're offline.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } })
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event
  if (request.method !== "GET") return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === "navigate") {
    event.respondWith(navigate(event))
    return
  }
  if (url.pathname === "/api/catalog" || url.pathname === "/api/areas" || url.pathname === "/api/metros") {
    event.respondWith(networkFirst(request, DATA))
    return
  }
  if (url.pathname.startsWith("/api/")) return
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(cacheFirst(request))
    return
  }
  if (/\.(png|svg|webmanifest)$/.test(url.pathname)) event.respondWith(networkFirst(request, STATIC))
})
