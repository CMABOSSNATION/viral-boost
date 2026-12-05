/* Runs before first paint so there is no flash of the wrong theme. Same-origin file => allowed by our strict CSP. */
(function () {
  try {
    var saved = localStorage.getItem('sb-theme');
    var dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  } catch (e) { /* storage blocked: fall back to CSS default */ }
})();
