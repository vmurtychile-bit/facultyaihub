// Small "Sign in / My account" button shown on every page.
// It lives outside the page template so it never interferes with Vik's designs.

import { supabase, getMyProfile, isAdminRole } from './supabase.js';
import { getLang } from './i18n.js';

const TEXT = {
  en: { signIn: 'Sign in', account: 'My account', admin: 'Admin' },
  es: { signIn: 'Iniciar sesión', account: 'Mi cuenta', admin: 'Administración' },
};

const box = document.createElement('nav');
box.className = 'fah-account-widget';
box.setAttribute('aria-label', 'Account');
document.body.appendChild(box);

function link(href, label) {
  const a = document.createElement('a');
  a.href = href;
  a.textContent = label;
  return a;
}

async function render() {
  const t = TEXT[getLang()];
  const profile = await getMyProfile();
  box.replaceChildren();
  if (!profile) {
    box.append(link('account.html', t.signIn));
    return;
  }
  const name = profile.display_name || t.account;
  box.append(link('account.html', name));
  if (isAdminRole(profile.role)) box.append(link('admin.html', t.admin));
}

render();
supabase.auth.onAuthStateChange(() => render());
// The designed pages announce language changes (dc-lite.js), so the button follows ES/EN.
window.addEventListener('fah:prefs', () => render());
