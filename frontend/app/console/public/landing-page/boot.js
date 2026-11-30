/* global document, localStorage, window */
/* Runs before the first paint (a classic script, since the CSP allows no inline scripts).
   1) Applies the saved theme so the opening presentation already matches it. Same rule as ThemeProvider's `readInitial`.
   2) Loads the web font without blocking the first paint; the page shows in the fallback font until it arrives. */
(function () {
  var root = document.documentElement;
  try {
    var theme = localStorage.getItem('dio-theme');
    if (theme !== 'light' && theme !== 'dark') {
      theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    root.setAttribute('data-theme', theme);
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
  } catch {
    /* Storage is optional; the opening keeps the light default. */
  }

  var font = document.createElement('link');
  font.rel = 'stylesheet';
  font.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap';
  document.head.appendChild(font);
})();
