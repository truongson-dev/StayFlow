export const guestQrAvailableEvent = 'stayflow:guest-qr-available';
export const guestQrReadEvent = 'stayflow:guest-qr-read';

/** Server-safe startup script. Credentials remain in the browser page's private RAM. */
export function guestQrEntryScript(basePath: string): string {
  const root = JSON.stringify(basePath.replace(/\/$/, '')).replace(/</g, '\\u003c');
  return `(function () {
    var pending = null;
    var root = ${root};
    function capture(event) {
      if (location.pathname !== root && location.pathname !== root + '/') return;
      var fragment = location.hash;
      if (!fragment && event && typeof event.newURL === 'string') {
        try {
          var navigation = new URL(event.newURL);
          if (navigation.origin !== location.origin || navigation.pathname !== location.pathname) return;
          fragment = navigation.hash;
        } catch (_) { return; }
      }
      var params = new URLSearchParams(fragment.slice(1));
      if (!params.has('q') && !params.has('access_token')) return;
      pending = fragment;
      if (location.hash === fragment) history.replaceState(history.state, '', location.pathname + location.search);
      window.dispatchEvent(new Event('${guestQrAvailableEvent}'));
    }
    window.addEventListener('hashchange', capture, true);
    window.addEventListener('${guestQrReadEvent}', function (event) {
      if (typeof event.detail !== 'function' || pending === null) return;
      var credential = pending;
      pending = null;
      event.detail(credential);
    });
    capture();
  })();`;
}
