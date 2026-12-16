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

let session = null;
let profile = null;
let version = 0;

function draw() {
  const t = TEXT[getLang()];
  box.replaceChildren();
  if (!session) { box.append(link('account.html', t.signIn)); return; }
  box.append(link('account.html', (profile && profile.display_name) || t.account));
  if (profile && isAdminRole(profile.role)) box.append(link('admin.html', t.admin));
}

// The session comes with the auth event: no Supabase calls inside the callback (supabase-js warns that they
// can lock up). Only the newest event draws, so a slow profile request can't show a stale name.
supabase.auth.onAuthStateChange((_event, s) => {
  session = s;
  const mine = ++version;
  draw();
  setTimeout(async () => {
    const p = s ? await getMyProfile(s) : null;
    if (mine !== version) return;
    profile = p;
    draw();
  }, 0);
});
// The designed pages announce language changes (dc-lite.js), so the button follows ES/EN.
window.addEventListener('fah:prefs', () => draw());
