// Service worker: deixa o app abrir offline (cache do "esqueleto" do app).
const CACHE = 'appfit-v9';
const SHELL = [
  './', './index.html', './styles.css', './app.js', './db.js',
  './nutrition.js', './charts.js', './manifest.json', './icon.svg',
  './auth.js', './firebase-config.js', './ai.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Arquivos do app: rede primeiro (pega atualizações), cache se estiver offline.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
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
