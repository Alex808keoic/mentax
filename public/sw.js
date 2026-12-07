/**
 * Service worker de Mentax: que la app se abra sin conexión.
 *
 * Tus datos viven en IndexedDB (lib/store/db.ts) y no pasan por aquí. Aquí solo se
 * guardan los archivos de la propia app.
 *
 * - Navegación (el HTML): primero la red y, si no hay, lo guardado. Así una versión
 *   nueva llega en cuanto hay cobertura.
 * - Estáticos de Next (`/_next/static/…`) e iconos: primero lo guardado. Los de Next
 *   llevan hash en el nombre y nunca cambian de contenido.
 * - Nunca: /api/*, lo que no sea GET ni la vuelta de Google (`?code=`, de un solo uso).
 *
 * Al subir CACHE_VERSION se borran las cachés anteriores.
 */

const CACHE_VERSION = 'mentax-v2'
const OFFLINE_URL = '/'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.add(OFFLINE_URL))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('mentax-') && key !== CACHE_VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

/** Guarda una respuesta buena del propio origen. Errores y opacas no se guardan. */
async function store(request, response) {
  if (!response || response.status !== 200 || response.type !== 'basic') return response
  const cache = await caches.open(CACHE_VERSION)
  await cache.put(request, response.clone())
  return response
}

/** HTML: red primero; sin red, la copia de esa página o la de la raíz (la app es una sola página). */
async function networkFirst(request) {
  try {
    return await store(request, await fetch(request))
  } catch {
    return (await caches.match(request)) ?? (await caches.match(OFFLINE_URL)) ?? Response.error()
  }
}

/** Estáticos: lo guardado primero, porque no cambian. */
async function cacheFirst(request) {
  const cached = await caches.match(request)
  if (cached) return cached
  try {
    return await store(request, await fetch(request))
  } catch {
    return Response.error()
  }
}

/** La página avisa de lo que ya descargó antes de que esto existiera: se guarda (solo estáticos propios). */
self.addEventListener('message', (event) => {
  const data = event.data
  if (!data || data.type !== 'cache-urls' || !Array.isArray(data.urls)) return
  const urls = data.urls.filter((u) => typeof u === 'string' && u.startsWith(`${self.location.origin}/_next/static/`))
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      Promise.all(urls.map((u) => cache.match(u).then((hit) => hit ?? cache.add(u).catch(() => {})))),
    ),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    // La vuelta de Google trae un código de un solo uso: a la red y sin guardar.
    event.respondWith(url.searchParams.has('code') ? fetch(request) : networkFirst(request))
    return
  }

  if (url.pathname.startsWith('/_next/static/') || /\.(png|svg|ico|woff2?|webmanifest)$/.test(url.pathname) || url.pathname === '/manifest.webmanifest') {
    event.respondWith(cacheFirst(request))
  }
})
