/* global document, window */
/* First-entry presentation, independent of the app bundle and image/font downloads. */
(function () {
  var intro = document.getElementById('boot-intro');
  if (!intro) return;
  var sessionKey = 'stayflow:intro-completed';
  var completed = false;
  try {
    completed = window.sessionStorage.getItem(sessionKey) === '1';
  } catch {
    /* Storage can be blocked; same-site navigation is still recognized below. */
  }
  var internalEntry = false;
  try {
    internalEntry = Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin;
  } catch {
    /* An absent or malformed referrer is a fresh entry. */
  }
  if (completed || internalEntry) {
    intro.remove();
    return;
  }

  intro.hidden = false;
  var finished = false;
  var shown = false;
  var reveal = window.setTimeout(function () {
    if (finished) return;
    shown = true;
    intro.classList.add('is-visible');
  }, 300);
  var removal;
  function remove() {
    window.clearTimeout(removal);
    window.removeEventListener('pageshow', restore);
    intro.remove();
  }
  function finish() {
    if (finished) return;
    finished = true;
    window.clearTimeout(reveal);
    window.removeEventListener('stayflow:ready', finish);
    try {
      window.sessionStorage.setItem(sessionKey, '1');
    } catch {
      /* The current document still finishes even when storage is unavailable. */
    }
    if (!shown || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      remove();
      return;
    }
    intro.classList.add('is-leaving');
    removal = window.setTimeout(remove, 300);
  }
  function restore(event) {
    // Finish an interrupted exit, but never dismiss an app that is still loading.
    if (event.persisted && finished) remove();
  }
  window.addEventListener('stayflow:ready', finish);
  window.addEventListener('pageshow', restore);
  // Deliberately no timeout: keep the opening until the app reports readiness.
})();
