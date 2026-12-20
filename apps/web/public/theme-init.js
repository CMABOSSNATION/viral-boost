/* Runs before first paint so there is no flash of the wrong theme. Same-origin file => allowed by our strict CSP. */
(function () {
  try {
    var saved = localStorage.getItem('sb-theme');
    // Light by default; dark only when the person chose it.
    var dark = saved ? saved === 'dark' : false;
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  } catch (e) { /* storage blocked: fall back to CSS default */ }
})();
