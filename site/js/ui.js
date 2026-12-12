// Small helpers shared by the account and admin pages.

import { getLang, setLang } from './i18n.js';

/** Fills every [data-t] element with its translation and wires the ES/EN buttons. */
export function setupPage(dict, onLangChange) {
  const apply = () => {
    const lang = getLang();
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach((el) => {
      el.textContent = dict[lang][el.dataset.t] ?? dict.en[el.dataset.t] ?? '';
    });
    document.querySelectorAll('[data-lang]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
    });
    if (dict[lang].pageTitle) document.title = dict[lang].pageTitle;
    if (onLangChange) onLangChange();
  };
  document.querySelectorAll('[data-lang]').forEach((b) => {
    b.addEventListener('click', () => { setLang(b.dataset.lang); apply(); });
  });
  apply();
}

/** Shows a message in the section's status line. Text only: never HTML. */
export function showMessage(section, text, isError = false) {
  const el = section.querySelector('.fah-msg');
  el.textContent = text || '';
  el.classList.toggle('error', Boolean(isError));
}

/** Disables a form's button while an async action runs. */
export async function withBusy(form, action) {
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try { return await action(); } finally { button.disabled = false; }
}
