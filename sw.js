const CACHE_NAME = 'alconote-v3.61.13';
const STATIC_CACHE = 'alconote-static-v3.61.13';
const DYNAMIC_CACHE = 'alconote-dynamic-v3.61.13';
const BUILD_ID = 'fce87f97ef99fd56b6cc';
const SHELL_CACHE = STATIC_CACHE + '-' + BUILD_ID;
const STATIC_FILES = [
    '/index.html',
    '/manifest.json',
    '/assets/vendor/react.production.min.js',
    '/assets/vendor/react-dom.production.min.js',
    '/assets/vendor/dexie.min.js',
    '/assets/vendor/supabase.js',
    '/assets/fonts/fonts.css',
    '/assets/fonts/geist-latin-ext-wght-normal.woff2',
    '/assets/fonts/geist-latin-wght-normal.woff2',
    '/assets/fonts/geist-mono-latin-ext-wght-normal.woff2',
    '/assets/fonts/geist-mono-latin-wght-normal.woff2',
    '/assets/fonts/instrument-serif-latin-400-italic.woff2',
    '/assets/fonts/instrument-serif-latin-400-normal.woff2',
    '/assets/fonts/instrument-serif-latin-ext-400-italic.woff2',
    '/assets/fonts/instrument-serif-latin-ext-400-normal.woff2',
    '/assets/vendor/leaflet/leaflet.css',
    '/assets/vendor/leaflet/leaflet.js',
    '/assets/vendor/leaflet/MarkerCluster.css',
    '/assets/vendor/leaflet/leaflet.markercluster.js',
    '/assets/vendor/leaflet/leaflet-heat.js',
    '/js/pwa.js',
    '/js/database.js',
    '/js/scanner/product-lookup.js',
    '/js/scanner/camera-scanner.js',
    '/js/share-config.js',
    // React UI (precompiled JSX)
    '/proto/dist/i18n.js',
    '/proto/dist/shared.js',
    '/proto/dist/data.js',
    '/proto/dist/stats-charts.js',
    '/proto/dist/categories.js',
    '/proto/dist/history.js',
    '/proto/dist/bac-engine.js',
    '/proto/dist/stats-map.js',
    '/proto/dist/companions.js',
    '/proto/dist/stats.js',
    '/proto/dist/sessions.js',
    '/proto/dist/share.js',
    '/proto/dist/account.js',
    '/proto/dist/friends.js',
    '/proto/dist/compare.js',
    '/proto/dist/leaderboard.js',
    '/proto/dist/modals.js',
    '/proto/dist/wrapped.js',
    '/proto/dist/app.js',
    '/assets/icons/apple-touch-icon.png',
    '/assets/icons/icon-128x128.png',
    '/assets/icons/icon-144x144.png',
    '/assets/icons/icon-152x152.png',
    '/assets/icons/icon-192x192.png',
    '/assets/icons/icon-384x384.png',
    '/assets/icons/icon-512x512.png',
    '/assets/icons/icon-72x72.png',
    '/assets/icons/icon-96x96.png',
    '/assets/icons/maskable-512.png',
];

const NAVIGATION_TIMEOUT_MS = 3500;
const API_TIMEOUT_MS = 8000;

self.addEventListener('install', event => {
    // Une seule erreur annule l'installation, sans toucher au shell actif.
    event.waitUntil(installShell());
});

async function installShell() {
    const cache = await caches.open(SHELL_CACHE);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    try {
        await cache.addAll(STATIC_FILES.map(path => new Request(path, { cache: 'reload', signal: ctrl.signal })));
        // Les hébergeurs SPA peuvent servir index.html avec un statut 200 pour un script absent.
        await Promise.all(STATIC_FILES.filter(path => path.endsWith('.js')).map(async path => {
            const response = await cache.match(path);
            if (!/javascript|ecmascript/i.test(response?.headers.get('content-type'))) {
                throw new Error('Script de démarrage invalide : ' + path);
            }
        }));
    } finally { clearTimeout(timer); }
}

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        await self.clients.claim();
        const keys = await caches.keys();
        await Promise.allSettled(keys
            .filter(key => /^alconote-(static|dynamic)-v\d+\.\d+\.\d+(-[a-f0-9]+)?$/.test(key)
                && key !== SHELL_CACHE && key !== DYNAMIC_CACHE)
            .map(key => caches.delete(key)));
    })());
});

self.addEventListener('message', event => {
    switch (event.data?.type) {
        case 'GET_VERSION':
            event.ports[0]?.postMessage({ version: CACHE_NAME });
            break;
        case 'SKIP_WAITING':
            event.waitUntil(self.skipWaiting());
            break;
        case 'CLEAR_CACHE':
            event.waitUntil(caches.delete(DYNAMIC_CACHE));
            break;
    }
});

function isShellNavigation(url) {
    return url.pathname === '/' || url.pathname === '/index.html';
}

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET' || request.headers.has('authorization') || request.headers.has('range')) return;
    const url = new URL(request.url);
    if (url.origin === self.location.origin) {
        if (request.mode === 'navigate') {
            event.respondWith(isShellNavigation(url) ? shellFirst(request) : fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS));
        } else if (STATIC_FILES.includes(url.pathname)) {
            event.respondWith(staticFirst(request, url.pathname));
        }
    } else if (url.origin === 'https://world.openfoodfacts.org' &&
        /^\/api\/v0\/product\/\d{8,14}\.json$/.test(url.pathname) && !url.search) {
        event.respondWith(productFirst(request));
    }
    // Supabase, géocodage, tuiles et URL inconnues restent hors Cache Storage.
});

async function fetchWithTimeout(request, ms, consume = response => response) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
        return await consume(await fetch(request, { signal: ctrl.signal }));
    } finally {
        clearTimeout(timer);
    }
}

async function match(key, cacheName) {
    try { return await caches.match(key, { cacheName }); }
    catch { return undefined; }
}

function shellFirst(request) {
    return staticFirst(request, '/index.html');
}

async function staticFirst(request, key) {
    const cached = await match(key, SHELL_CACHE);
    if (cached) return cached;
    try {
        return await fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS);
    } catch {
        // Bilingue : le service worker ne connaît pas le réglage de langue de l'app.
        return new Response('AlcoNote est indisponible hors ligne. Reconnectez-vous puis actualisez.\nAlcoNote is unavailable offline. Reconnect, then refresh.', {
            status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
    }
}

async function remember(request, response) {
    if (!response.ok || response.status === 206 || /no-store|private/i.test(response.headers.get('cache-control'))) return;
    try {
        const cache = await caches.open(DYNAMIC_CACHE);
        await cache.put(request, response.clone());
        const keys = await cache.keys();
        await Promise.all(keys.slice(0, -100).map(key => cache.delete(key)));
    } catch { /* Un quota épuisé ne doit pas masquer une réponse valide. */ }
}

async function productFirst(request) {
    try {
        return await fetchWithTimeout(request, 4500, async response => {
            if (response.status >= 500 || response.status === 429) return await match(request, DYNAMIC_CACHE) || response;
            if (response.ok) {
                const data = await response.clone().json();
                if (data.status === 1 && data.product) await remember(request, response);
            }
            return response;
        });
    } catch {
        return await match(request, DYNAMIC_CACHE) || new Response(JSON.stringify({ status: 0, error: 'offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
    }
}
