// A retiring service worker (docs/40_THE_DOMAIN.md DM3, finding 6). The old
// app's own worker (src/sw-template.js) has no skipWaiting()/clients.claim()
// on purpose -- a running app shouldn't update itself out from under an open
// tab. This one is the opposite on purpose: its only job is to replace that
// worker as fast as possible so a home-screen icon stops serving the cached
// app and shows the moved notice instead.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: 'window' });
    for(const client of clients){
      client.navigate(client.url);
    }
  })());
});
