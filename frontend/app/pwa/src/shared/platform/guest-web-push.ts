/** A browser permission decision, not a network or subscription failure. */
export class GuestPushPermissionDeclined extends Error {}

/** Online-only browser adapter: no API cache, subscription secrets or guest data in application storage. */
export function guestPushCapability(): 'available' | 'unavailable' | 'denied' {
  if (
    typeof window === 'undefined' ||
    !window.isSecureContext ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  )
    return 'unavailable';
  return Notification.permission === 'denied' ? 'denied' : 'available';
}
export async function enableGuestPush(applicationServerKey: string) {
  if (guestPushCapability() !== 'available') throw new Error('Push unavailable');
  // Permission must be requested directly within the user's click, before waiting on registration/network.
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') throw new GuestPushPermissionDeclined('Push permission not granted');
  const registration = await navigator.serviceWorker.register('/guest-push-sw.js', {
    scope: '/',
    updateViaCache: 'none',
  });
  await navigator.serviceWorker.ready;
  const normalized = applicationServerKey.replace(/-/g, '+').replace(/_/g, '/');
  const key = Uint8Array.from(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')), (char) =>
    char.charCodeAt(0),
  );
  let existing = await registration.pushManager.getSubscription();
  const previousKey = existing?.options.applicationServerKey;
  if (
    existing &&
    (!previousKey ||
      new Uint8Array(previousKey).length !== key.length ||
      !new Uint8Array(previousKey).every((value, index) => value === key[index]))
  ) {
    await existing.unsubscribe();
    existing = null;
  }
  const subscription =
    existing ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  const value = subscription.toJSON();
  if (!value.endpoint || !value.keys?.p256dh || !value.keys.auth) throw new Error('Push subscription incomplete');
  return { endpoint: value.endpoint, keys: { p256dh: value.keys.p256dh, auth: value.keys.auth } };
}
export async function disableGuestPush() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  await subscription?.unsubscribe();
  const notifications = await registration?.getNotifications();
  notifications?.forEach((notification) => notification.close());
}
const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value);
export function observeGuestPushOpen(open: (id: string) => void) {
  const url = new URL(window.location.href);
  const id = url.searchParams.get('guestNotification');
  if (id !== null) {
    url.searchParams.delete('guestNotification');
    window.history.replaceState(window.history.state, '', url);
    if (validId(id)) open(id);
  }
  const listener = (event: MessageEvent) => {
    if (event.origin && event.origin !== window.location.origin) return;
    if (event.data?.type === 'GUEST_PUSH_OPEN' && validId(event.data.notificationId)) {
      event.ports?.[0]?.postMessage('accepted');
      open(event.data.notificationId);
    }
  };
  navigator.serviceWorker?.addEventListener('message', listener);
  return () => navigator.serviceWorker?.removeEventListener('message', listener);
}

export async function hasGuestPushSubscription() {
  if (guestPushCapability() !== 'available' || Notification.permission !== 'granted') return false;
  const registration = await navigator.serviceWorker.getRegistration('/');
  return Boolean(await registration?.pushManager.getSubscription());
}

/** Existing entry intent preserves the browser's transient activation; never called from an effect. */
export function requestGuestPushEntry() {
  if (navigator.userActivation?.isActive) window.dispatchEvent(new Event('stayflow:guest-entry-intent'));
}
export function guestPushPermission() {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}
export function subscribeGuestPushEntry(action: () => void) {
  const serviceClick = (event: MouseEvent) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const target = event.target;
    if (target.closest('#guest-service-entry') && target.closest('button,[role="tab"]')) action();
  };
  window.addEventListener('stayflow:guest-entry-intent', action);
  document.addEventListener('click', serviceClick, true);
  return () => {
    window.removeEventListener('stayflow:guest-entry-intent', action);
    document.removeEventListener('click', serviceClick, true);
  };
}
