// Hangr Replies service worker: notifications only. Nothing is cached, so customer messages never sit on the device
// and a new version is never stale.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { /* empty push */ }
  e.waitUntil((async () => {
    if (d.waiting != null && self.navigator.setAppBadge) await self.navigator.setAppBadge(d.waiting).catch(() => {});
    for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ t: 'new' });
    await self.registration.showNotification(d.title || 'New reply', { body: d.body || 'Open Replies to read it.', tag: d.tag, renotify: !!d.tag, icon: 'icon-192.png', data: { org: d.org, mobile: d.mobile } });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const d = e.notification.data || {};
  const hash = d.mobile ? '#/c/' + encodeURIComponent(d.mobile) : '#/';
  e.waitUntil((async () => {
    const w = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))[0];
    if (w) { w.postMessage({ t: 'open', hash }); return w.focus(); }
    return self.clients.openWindow('./' + hash);
  })());
});
