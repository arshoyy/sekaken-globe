// 世界遺産グローブの Service Worker（オフライン対応）
// - 自前のファイル：ネット優先、つながらなければ保存した版を使う（更新がすぐ反映される）
// - CDN（MapLibre・フォント）：保存した版を優先
// - 地図タイル：保存した版を優先し、上限を超えたら古いものから消す
const VERSION = 'v5';
const SHELL = `shell-${VERSION}`;
const LIBS = `libs-${VERSION}`;
const TILES = 'tiles';
const TILE_MAX = 600;
const PRECACHE = [
  './', 'index.html', 'drill.html', 'css/style.css', 'js/app.js', 'js/engine-maplibre.js',
  'data/sites.geojson', 'data/ja-notes.csv', 'data/questions.json', 'drill2.html', 'data/questions-2kyu.json', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (![SHELL, LIBS, TILES].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function networkFirst(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req, { ignoreSearch: true })) || (await cache.match('index.html')) || Response.error();
  }
}

async function cacheFirst(req, name, max) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') {
    await cache.put(req, res.clone());
    if (max) {
      const keys = await cache.keys();
      for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
    }
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) { e.respondWith(networkFirst(req)); return; }
  if (/(^|\.)cartocdn\.com$/.test(url.hostname)) { e.respondWith(cacheFirst(req, TILES, TILE_MAX)); return; }
  if (/^(unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(url.hostname)) { e.respondWith(cacheFirst(req, LIBS)); }
  // それ以外（Wikimedia の画像など）はブラウザに任せる
});
