/* Runs before first paint so there is no flash of the wrong theme. Same-origin file => allowed by our strict CSP. */
(function () {
  try {
    var saved = localStorage.getItem('sb-theme');
    // The new look is dark first: it stays dark unless the person chose light themselves.
    var dark = saved ? saved === 'dark' : true;
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  } catch (e) { /* storage blocked: fall back to CSS default */ }
})();
