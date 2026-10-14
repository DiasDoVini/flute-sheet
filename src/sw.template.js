/* Service worker do Flauta Partitura (uso offline).
 * Gerado no build por vite.config.ts: os marcadores de VERSION e ASSETS são trocados
 * pela versão (hash do conteúdo) e pela lista de arquivos do build.
 *
 * - Página (navegação): rede primeiro, com limite de tempo; sem rede, usa a cópia salva.
 * - Demais arquivos do app: cópia salva primeiro (os nomes têm hash, não mudam).
 * - Versão nova: assume na hora e apaga os caches antigos.
 */
const VERSION = '__VERSION__';
const CACHE = `flauta-${VERSION}`;
const ASSETS = __ASSETS__;
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('flauta-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return; // biblioteca: sempre a rede, nunca cópia velha
  event.respondWith(req.mode === 'navigate' ? page(req) : asset(req));
});

const indexUrl = () => new URL('index.html', self.registration.scope).href;

async function page(req) {
  const cache = await caches.open(CACHE);
  const network = fetch(req).then((res) => {
    if (res.ok) cache.put(indexUrl(), res.clone());
    return res;
  });
  network.catch(() => {}); // a falha é tratada abaixo
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS, null));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
  } catch {
    /* sem rede: cai na cópia salva */
  }
  const saved = await cache.match(indexUrl());
  return saved ?? network;
}

async function asset(req) {
  const hit = await caches.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    const copy = res.clone();
    caches.open(CACHE).then((cache) => cache.put(req, copy));
  }
  return res;
}
