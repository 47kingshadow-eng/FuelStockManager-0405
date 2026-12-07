self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  if (event.request.mode === 'navigate') event.respondWith(fetch(event.request).catch(() => new Response('Fuel Stock Manager nécessite une connexion pour sécuriser et synchroniser le stock.', {headers: {'Content-Type': 'text/plain; charset=utf-8'}})));
});
