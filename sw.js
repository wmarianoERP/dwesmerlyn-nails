'use strict';

/* ==========================================================================
   Service Worker — D` Wesmerlyn Nails PWA
   - Precache de shell estático e íconos
   - Stale-While-Revalidate para shell mutable (CSS, JS, manifest)
   - Cache-First para activos inmutables (íconos e imágenes)
   - Network-First con respaldo offline.html para navegación HTML
   - Versionado de caché y limpieza automática de cachés antiguas
   ========================================================================== */

const CACHE_VERSION = 'v2.4.1';
const STATIC_CACHE = `wesmerlyn-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `wesmerlyn-runtime-${CACHE_VERSION}`;

const NETWORK_FIRST_PATHS = new Set([
  '/config.js'
]);

const STALE_WHILE_REVALIDATE_PATHS = new Set([
  '/app.js',
  '/styles.css',
  '/manifest.webmanifest'
]);

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/config.js',
  '/app.js',
  '/manifest.webmanifest',
  '/offline.html',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/favicon-32.png',
  '/icons/icon.svg',
  '/images/hero-editorial.jpg'
];

// Instalación: precache de archivos esenciales
// Nota: no llamamos a self.skipWaiting() aquí para evitar recargas abruptas
// mientras una clienta completa una reserva; la UI ofrece el botón "Actualizar ahora".
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
});

// Activación: limpiar cachés de versiones anteriores
self.addEventListener('activate', (event) => {
  const validCaches = new Set([STATIC_CACHE, RUNTIME_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !validCaches.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Permitir actualización inmediata desde la UI
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Estrategias de caché en fetch
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Solo manejar solicitudes GET del mismo origen
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Nunca cachear el Service Worker ni el panel privado de agenda
  if (url.pathname === '/sw.js' || url.pathname === '/admin.html' || url.pathname === '/admin.js') return;

  // 1. Navegación HTML -> Network-First con respaldo en caché y offline.html
  if (request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  // 2. Configuración central (config.js) -> Network-First para reflejar cambios de backend al instante
  if (NETWORK_FIRST_PATHS.has(url.pathname)) {
    event.respondWith(networkFirstAsset(request));
    return;
  }

  // 3. Shell mutable (app.js, styles.css, manifest) -> Stale-While-Revalidate
  if (STALE_WHILE_REVALIDATE_PATHS.has(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  // 4. Activos estáticos inmutables (íconos, imágenes) -> Cache-First
  event.respondWith(cacheFirstStatic(request));
});

async function networkFirstAsset(request) {
  const cache = await caches.open(STATIC_CACHE);
  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (_) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    return new Response('', { status: 503, statusText: 'Offline' });
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });

  const networkPromise = fetch(request)
    .then((networkResponse) => {
      if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
        cache.put(request, networkResponse.clone());
      }
      return networkResponse;
    })
    .catch(() => null);

  if (cached) {
    return cached;
  }

  const fresh = await networkPromise;
  return fresh || new Response('', { status: 503, statusText: 'Offline' });
}

async function networkFirstNavigation(request) {
  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok) {
      const cache = await caches.open(RUNTIME_CACHE);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (_) {
    const cachedPage = await caches.match(request);
    if (cachedPage) return cachedPage;

    return caches.match('/offline.html');
  }
}

async function cacheFirstStatic(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
      const cache = await caches.open(STATIC_CACHE);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (_) {
    return new Response('', { status: 503, statusText: 'Offline' });
  }
}
