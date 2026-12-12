// Runs before the first paint so the saved theme never flashes. Kept out of the HTML for the security policy.
(function () {
  var saved = null;
  try {
    saved = localStorage.getItem('worknest.theme');
  } catch {
    /* storage may be blocked */
  }
  var dark = saved === 'dark' || (saved !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
})();
