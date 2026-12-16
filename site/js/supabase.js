// Shared Supabase client and small helpers used by every page.

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_JS_URL } from './config.js';

// Read before the client starts: it removes the tokens from the URL once it has used them.
// Invitation and password-reset links both end with the visitor choosing a password.
const linkType = new URLSearchParams(location.hash.slice(1)).get('type');
export const cameFromRecoveryLink = linkType === 'recovery' || linkType === 'invite';

// The library is served by this site (js/vendor/supabase-js-*.umd.js, one file, loaded by each page before this
// module). The CDN is only a backup: its version is split into 7 files, and one failed file breaks every page.
const lib = window.supabase && typeof window.supabase.createClient === 'function'
  ? window.supabase
  : await import(SUPABASE_JS_URL);

// Session lock inside this page only. By default supabase-js shares one browser lock across all tabs; in Safari a
// tab, or a page kept for the Back button, can keep that lock, and then getSession() waits forever on every other
// page (Vik's case on 15 Dec 2026: signed in according to the menu, signed out according to Tango, Talk and Time
// Machine). Two tabs refreshing the token at the same time is harmless: Supabase accepts a reused refresh token
// for a few seconds.
const queues = {};
async function pageLock(name, _acquireTimeout, fn) {
  const before = queues[name] || Promise.resolve();
  let release;
  const mine = new Promise((resolve) => { release = resolve; });
  queues[name] = before.then(() => mine);
  await before.catch(() => {});
  try { return await fn(); } finally { release(); }
}

export const supabase = lib.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, lock: pageLock },
});

/** Resolves to fallback if promise takes longer than ms. */
export function withTimeout(promise, ms, fallback) {
  let timer;
  return Promise.race([
    promise,
    new Promise((resolve) => { timer = setTimeout(() => resolve(fallback), ms); }),
  ]).finally(() => clearTimeout(timer));
}

const TIMED_OUT = { timedOut: true };

/** Current session or null. Never waits more than ms (then resolves to null). */
export async function getSession(ms = 8000) {
  const res = await withTimeout(supabase.auth.getSession(), ms, TIMED_OUT);
  if (res === TIMED_OUT) { console.warn('facultyaihub: the session check timed out'); return null; }
  return res.data.session;
}

/** Like getSession, but tells a timeout apart: { session, timedOut }. */
export async function checkSession(ms = 8000) {
  const res = await withTimeout(supabase.auth.getSession(), ms, TIMED_OUT);
  return res === TIMED_OUT ? { session: null, timedOut: true } : { session: res.data.session, timedOut: false };
}

/** Profile of the signed-in user ({ id, display_name, role }) or null. */
export async function getMyProfile(session) {
  const s = session === undefined ? await getSession() : session;
  if (!s) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, display_name, role')
    .eq('id', s.user.id)
    .single();
  if (error) return null;
  return data;
}

export const isAdminRole = (role) => role === 'admin' || role === 'superadmin';
