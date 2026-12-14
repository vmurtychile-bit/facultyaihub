/* Theme and language shared by every page. Loaded as a normal (blocking) script in <head>, before anything is
   painted, so the page never flashes the wrong theme. Saved choices live in localStorage ('fah-theme',
   'fah-lang'); without a saved choice it follows the system theme and the browser language.
   Designed pages read window.FAH_PREFS (see dc-lite.js); the account, admin and history pages use the
   data-theme attribute through css/app.css. */
(function () {
  var theme = null, lang = null;
  try { theme = localStorage.getItem('fah-theme'); lang = localStorage.getItem('fah-lang'); } catch (e) {}
  var dark = theme === 'dark' || (theme !== 'light' && !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches));
  if (lang !== 'en' && lang !== 'es') lang = (navigator.language || '').toLowerCase().indexOf('es') === 0 ? 'es' : 'en';
  window.FAH_PREFS = { dark: dark, lang: lang };
  var root = document.documentElement;
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  root.lang = lang;
  root.style.background = dark ? '#12161D' : '#FAF8F3';
  root.style.colorScheme = dark ? 'dark' : 'light';
})();
