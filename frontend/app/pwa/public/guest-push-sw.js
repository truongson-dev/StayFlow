/* global self, MessageChannel */
/* Online-only push worker. Deliberately no fetch handler or CacheStorage. */
self.addEventListener('push', (event) => {
  let data;
  try {
    data = event.data?.json();
  } catch {
    data = null;
  }
  const id =
    data?.type === 'GUEST_CHAT_MESSAGE' &&
    typeof data.notificationId === 'string' &&
    /^[a-zA-Z0-9_-]{1,160}$/.test(data.notificationId)
      ? data.notificationId
      : null;
  const language = self.navigator.language;
  const body = language.startsWith('ko')
    ? '직원에게서 새 메시지가 도착했습니다.'
    : language.startsWith('vi')
      ? 'Bạn có tin nhắn mới từ nhân viên.'
      : 'You have a new message from staff.';
  // Every delivered push is visible, including when a window is open (required by browser policy).
  event.waitUntil(
    self.registration.showNotification('StayFlow', {
      body,
      icon: '/pwa-192x192.png',
      tag: id ? `guest-message-${id}` : 'guest-message',
      data: { notificationId: id },
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const id = event.notification.data?.notificationId;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const client = windows.find((item) => new URL(item.url).origin === self.location.origin);
      if (client) {
        await client.focus();
        if (!id) return;
        const accepted = await new Promise((resolve) => {
          const channel = new MessageChannel();
          const timer = setTimeout(() => {
            channel.port1.close();
            resolve(false);
          }, 1000);
          channel.port1.onmessage = () => {
            clearTimeout(timer);
            channel.port1.close();
            resolve(true);
          };
          client.postMessage({ type: 'GUEST_PUSH_OPEN', notificationId: id }, [channel.port2]);
        });
        if (accepted) return;
        const target = new URL('/', self.location.origin);
        target.searchParams.set('guestNotification', id);
        await client.navigate(target.href);
        return;
      }
      const url = new URL('/', self.location.origin);
      if (id) url.searchParams.set('guestNotification', id);
      await self.clients.openWindow(url.href);
    })(),
  );
});
