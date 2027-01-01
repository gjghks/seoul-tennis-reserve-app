// 예전 주소에 설치된 서비스 워커를 지우고 새 주소로 보낸다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const name of await caches.keys()) await caches.delete(name);
  await self.registration.unregister();
  for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate('https://seoul-tennis.com/').catch(() => {});
})()));
