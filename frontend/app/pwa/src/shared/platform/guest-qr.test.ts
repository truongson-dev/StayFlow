import { afterEach, expect, it, vi } from 'vitest';
import { consumeGuestQrFromLocation, subscribeGuestQrLocation } from './guest-qr';
import { guestQrEntryScript } from '../qr-entry';
afterEach(() => vi.unstubAllGlobals());
it.each(['#access_token=secret', '#q=abcdefghijklmnopqrstuv'])(
  'scrubs incoming %s before callback and stops on unsubscribe',
  (fragment) => {
    const events = new EventTarget();
    const location = { hash: fragment, pathname: '/', search: '?language=vi' };
    const replaceState = vi.fn(() => {
      location.hash = '';
    });
    vi.stubGlobal('window', {
      location,
      history: { state: null, replaceState },
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
    });
    const callback = vi.fn((credential: string) => {
      expect(location.hash).toBe('');
      expect(credential).toBe(fragment);
    });
    const unsubscribe = subscribeGuestQrLocation(callback);
    events.dispatchEvent(new Event('hashchange'));
    expect(replaceState).toHaveBeenCalledWith(null, '', '/?language=vi');
    expect(callback).toHaveBeenCalledOnce();
    location.hash = '#ordinary-navigation';
    events.dispatchEvent(new Event('hashchange'));
    expect(callback).toHaveBeenCalledOnce();
    unsubscribe();
    location.hash = fragment;
    events.dispatchEvent(new Event('hashchange'));
    expect(callback).toHaveBeenCalledOnce();
  },
);

it('retains a QR captured before the guest bootstrap mounts, consuming it once without browser storage', () => {
  const events = new EventTarget();
  const location = { hash: '', pathname: '/', search: '' };
  const replaceState = vi.fn(() => {
    location.hash = '';
  });
  vi.stubGlobal('window', {
    location,
    history: { state: null, replaceState },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
  });
  vi.stubGlobal('location', location);
  vi.stubGlobal('history', { state: null, replaceState });
  // Start the page script before a React consumer is attached.
  new Function(guestQrEntryScript(''))();
  const unsubscribe = subscribeGuestQrLocation(() => {
    throw new Error('Unmounted consumer called');
  });
  unsubscribe();
  location.hash = '#access_token=synthetic-credential';
  events.dispatchEvent(new Event('hashchange'));
  expect(location.hash).toBe('');
  expect(consumeGuestQrFromLocation()).toBe('#access_token=synthetic-credential');
  expect(consumeGuestQrFromLocation()).toBeNull();
  location.pathname = '/checkin';
  location.hash = '#access_token=other-entry';
  events.dispatchEvent(new Event('hashchange'));
  expect(location.hash).toBe('#access_token=other-entry');
});

it('recovers a queued QR hash change after framework navigation has already cleared the current fragment', () => {
  const events = new EventTarget();
  const location = { hash: '', pathname: '/', search: '', origin: 'https://guest.example.test' };
  const replaceState = vi.fn();
  vi.stubGlobal('window', {
    location,
    history: { state: null, replaceState },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
  });
  vi.stubGlobal('location', location);
  vi.stubGlobal('history', { state: null, replaceState });
  new Function(guestQrEntryScript(''))();
  const change = new Event('hashchange');
  Object.defineProperty(change, 'newURL', { value: 'https://guest.example.test/#access_token=synthetic' });
  events.dispatchEvent(change);
  expect(consumeGuestQrFromLocation()).toBe('#access_token=synthetic');
  expect(consumeGuestQrFromLocation()).toBeNull();
  expect(replaceState).not.toHaveBeenCalled();
});
