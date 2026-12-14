// End-to-end check of accounts and roles against the hosted Supabase project,
// using the same public endpoints the website uses.
//
// Usage (Node 18+):
//   SUPABASE_SECRET_KEY=sb_secret_... node tests/auth-flow.test.mjs
//
// The secret key is only used to create and delete two temporary test accounts.
// Everything else runs with the public key, exactly like a visitor's browser.

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../src/js/config.js';

const SECRET = process.env.SUPABASE_SECRET_KEY;
if (!SECRET) { console.error('Set SUPABASE_SECRET_KEY first.'); process.exit(1); }

let failures = 0;
const check = (ok, label) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`); if (!ok) failures++; };

async function api(path, { method = 'GET', token, key = SUPABASE_PUBLISHABLE_KEY, body } = {}) {
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(SUPABASE_URL + path, { method, headers, body: body && JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
}

const admin = (path, opts = {}) => api(path, { ...opts, key: SECRET });
const stamp = Date.now();
const password = `Test${stamp}abc`;
const created = [];

async function makeUser(label) {
  const email = `fah-test-${label}-${stamp}@example.com`;
  const r = await admin('/auth/v1/admin/users', {
    method: 'POST', body: { email, password, email_confirm: true, user_metadata: { display_name: `Test ${label}` } },
  });
  if (r.status !== 200) throw new Error(`could not create ${label}: ${r.status} ${JSON.stringify(r.json)}`);
  created.push(r.json.id);
  const s = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
  return { id: r.json.id, email, token: s.json.access_token };
}

try {
  const user = await makeUser('user');
  const boss = await makeUser('admin');

  // Visitor without an account
  let r = await api('/rest/v1/profiles?select=id');
  check(r.status === 401 || (Array.isArray(r.json) && r.json.length === 0), 'visitor cannot read profiles');
  r = await api('/rest/v1/rpc/is_admin', { method: 'POST', body: {} });
  check(r.status === 404, 'role helpers are not exposed in the API');

  // Regular user
  check(Boolean(user.token), 'confirmed user can sign in');
  r = await api('/rest/v1/profiles?select=id,display_name,role', { token: user.token });
  check(r.status === 200 && r.json.length === 1 && r.json[0].role === 'user', 'user sees only their own profile, with role user');
  check(r.json?.[0]?.display_name === 'Test user', 'display name comes from sign-up');

  r = await api(`/rest/v1/profiles?id=eq.${user.id}`, { method: 'PATCH', token: user.token, body: { role: 'superadmin' } });
  check(r.status >= 400, 'user cannot promote themselves');

  r = await api('/rest/v1/rpc/admin_list_users', { method: 'POST', token: user.token, body: {} });
  check(r.status >= 400, 'user cannot list accounts');

  r = await api('/rest/v1/app_settings?select=ai_enabled', { token: user.token });
  check(r.status === 200 && r.json.length === 1, 'user can read global settings');

  // Promote the second account to admin with the secret key (like the SQL editor would)
  r = await admin(`/rest/v1/profiles?id=eq.${boss.id}`, { method: 'PATCH', body: { role: 'admin' } });
  check(r.status === 204 || r.status === 200, 'server can assign the admin role');

  r = await api('/rest/v1/rpc/admin_list_users', { method: 'POST', token: boss.token, body: {} });
  check(r.status === 200 && r.json.some((u) => u.email === user.email), 'admin can list accounts with email');

  r = await api(`/rest/v1/profiles?id=eq.${user.id}`, { method: 'PATCH', token: boss.token, body: { role: 'admin' } });
  const after = await admin(`/rest/v1/profiles?id=eq.${user.id}&select=role`);
  check(after.json?.[0]?.role === 'user', 'admin cannot change roles (only superadmin)');

  // Try to flip the switch, whatever its current value: it must stay as it was.
  const before = (await admin('/rest/v1/app_settings?select=ai_enabled')).json?.[0]?.ai_enabled;
  r = await api('/rest/v1/app_settings?id=eq.true', { method: 'PATCH', token: boss.token, body: { ai_enabled: !before } });
  const s = await admin('/rest/v1/app_settings?select=ai_enabled');
  check(typeof before === 'boolean' && s.json?.[0]?.ai_enabled === before, 'admin cannot change global settings');
} catch (e) {
  console.error('ERROR', e.message);
  failures++;
} finally {
  for (const id of created) await admin(`/auth/v1/admin/users/${id}`, { method: 'DELETE' });
  const left = await admin('/rest/v1/profiles?select=id&display_name=like.Test*');
  console.log(`cleanup: ${created.length} test accounts deleted, ${left.json?.length ?? '?'} left`);
}

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL AUTH CHECKS PASSED');
process.exit(failures ? 1 : 0);
