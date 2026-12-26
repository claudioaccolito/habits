// Offline app shell, relative to where the app is published. API calls (server
// mode only) always go to the network. Your data is never stored here.
const CACHE = 'habits-shell-v5';
const SHELL = [
  './', 'index.html', 'app.css', 'manifest.webmanifest', 'icons/favicon.svg', 'icons/icon-192.png', 'fonts/fraunces.woff2', 'fonts/fraunces-italic.woff2',
  'js/main.js', 'js/api.js', 'js/store.js', 'js/util.js', 'js/mode.js', 'js/localdb.js', 'js/backup.js', 'js/i18n.js', 'js/ui.js', 'js/charts.js',
  'js/domain.js', 'js/principles.js', 'js/webauthn.js',
  'js/views/auth.js', 'js/views/onboarding.js', 'js/views/today.js', 'js/views/habits.js', 'js/views/habit.js',
  'js/views/wizard.js', 'js/views/identities.js', 'js/views/insights.js', 'js/views/scorecard.js',
  'js/views/review.js', 'js/views/pact.js', 'js/views/settings.js', 'js/views/learn.js', 'js/views/more.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('habits-shell-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Network first (cheap 304s), cache as offline fallback.
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.open(CACHE).then((c) => c.match(e.request).then((r) => r || (e.request.mode === 'navigate' ? c.match('index.html') : Response.error()))))
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow(e.notification.data?.url || './');
  }));
});
