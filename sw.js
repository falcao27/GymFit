// Service worker: deixa o app abrir offline (cache do "esqueleto" do app).
const CACHE = 'appfit-v18';
const SHELL = [
  './', './index.html', './styles.css', './app.js', './db.js',
  './nutrition.js', './foods.js', './measures.js', './charts.js', './manifest.json', './icon.svg',
  './auth.js', './firebase-config.js', './ai.js',
  './assessment.js', './bodyfat.js', './guides.js', './report.js', './vendor/jspdf.umd.min.js',
];

// SDK do Firebase: a versão tem de ser a mesma de db.js e auth.js (npm test confere).
// Os arquivos de uma versão nunca mudam, por isso ficam num cache próprio e não são baixados de novo a cada atualização do app.
const FIREBASE = 'https://www.gstatic.com/firebasejs/13.4.0/';
const FB_CACHE = 'firebase-13.4.0';
const FB_FILES = ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js', 'firebase-app-check.js'].map((f) => FIREBASE + f);
const SLOW_MS = 2500; // sinal ruim: depois disso abre com o que está no aparelho

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const fb = await caches.open(FB_CACHE);
    await Promise.all(FB_FILES.map(async (u) => { if (!(await fb.match(u))) await fb.add(u); }));
    const shell = await caches.open(CACHE);
    await shell.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== FB_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

let slowUntil = 0; // rede travada: os próximos arquivos vêm direto do aparelho, sem esperar um por um

// Arquivos do app: rede primeiro (pega atualizações); do aparelho se estiver sem internet, lenta ou com erro no servidor.
async function appFile(e) {
  const page = e.request.mode === 'navigate';
  const key = page ? './' : e.request; // "/?convite=..." é a mesma página
  const cache = await caches.open(CACHE);
  const saved = () => cache.match(key);
  const network = fetch(e.request).then((res) => {
    if (res.ok && !res.redirected) { const copy = res.clone(); e.waitUntil(cache.put(key, copy).catch(() => {})); }
    return res;
  });
  network.catch(() => {});
  if (Date.now() < slowUntil) { const hit = await saved(); if (hit) return hit; }
  try {
    const res = await Promise.race([network, new Promise((ok) => setTimeout(ok, SLOW_MS, null))]);
    if (res && res.status < 500) return res;
    if (!res) slowUntil = Date.now() + 15_000;
    return (await saved()) || network;
  } catch {
    return (await saved()) || Response.error();
  }
}
async function firebaseFile(req) {
  const cache = await caches.open(FB_CACHE);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req.url, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (FB_FILES.includes(e.request.url)) return e.respondWith(firebaseFile(e.request));
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(appFile(e));
});

// Tocar na notificação ("Treino em andamento" / "Descanso concluído") volta para o app.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const c = list.find((w) => w.url.startsWith(self.registration.scope));
      return c ? c.focus() : self.clients.openWindow('./');
    })
  );
});
