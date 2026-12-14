// End-to-end check of the Tango Edge Function against the hosted project.
//
// Usage (Node 18+):
//   SUPABASE_SECRET_KEY=sb_secret_... node tests/tango-flow.test.mjs
//
// Creates a temporary user, switches the AI on for the test only (then restores the setting),
// sends real messages (cost: a fraction of a cent), checks history and access rules, and deletes
// everything it created.

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../src/js/config.js';

const SECRET = process.env.SUPABASE_SECRET_KEY;
if (!SECRET) { console.error('Set SUPABASE_SECRET_KEY first.'); process.exit(1); }

let failures = 0;
const check = (ok, label, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!ok) failures++; };

async function call(path, { method = 'GET', token, key = SUPABASE_PUBLISHABLE_KEY, body, prefer } = {}) {
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(SUPABASE_URL + path, { method, headers, body: body && JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
}
const admin = (path, opts = {}) => call(path, { ...opts, key: SECRET });
const tango = (token, body) => call('/functions/v1/tango', { method: 'POST', token, body });

const stamp = Date.now();
const created = [];
async function makeUser(label) {
  const email = `fah-tango-${label}-${stamp}@example.com`;
  const password = `Test${stamp}abc`;
  const r = await admin('/auth/v1/admin/users', { method: 'POST', body: { email, password, email_confirm: true } });
  created.push(r.json.id);
  const s = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
  return { id: r.json.id, token: s.json.access_token };
}

const original = (await admin('/rest/v1/app_settings?select=ai_enabled,tango_daily_limit')).json[0];
try {
  const user = await makeUser('a');
  const other = await makeUser('b');

  let r = await tango(null, { personas: ['dean'], mode: 'spar', text: 'Hi', lang: 'en' });
  check(r.status === 401, 'visitor without account is rejected');

  r = await tango(user.token, { personas: ['ghost'], mode: 'spar', text: 'Hi', lang: 'en' });
  check(r.status === 400, 'invalid expert is rejected');

  await admin('/rest/v1/app_settings?id=eq.true', { method: 'PATCH', body: { ai_enabled: false } });
  r = await tango(user.token, { personas: ['dean'], mode: 'spar', text: 'Hi', lang: 'en' });
  check(r.json?.status === 'fallback' && r.json?.reason === 'ai_disabled', 'AI off gives scripted fallback');

  // The daily limit counts AI replies: 3 (three experts) + 1 (follow-up) = 4, then the next one is refused.
  await admin('/rest/v1/app_settings?id=eq.true', { method: 'PATCH', body: { ai_enabled: true, tango_daily_limit: 4 } });
  const t0 = Date.now();
  r = await tango(user.token, {
    personas: ['dean', 'researcher', 'practitioner'], mode: 'spar', lang: 'en',
    text: 'We should ban AI in exams.',
  });
  const ms = Date.now() - t0;
  const ok = r.json?.status === 'ok' && r.json.replies?.length === 3;
  check(ok, 'three experts answer with AI', `(${ms} ms, failed: ${JSON.stringify(r.json?.failed ?? r.json)})`);
  const models = new Set((r.json?.replies ?? []).map((x) => x.model));
  check(models.size === 3, 'each expert uses a different model', [...models].join(', '));
  for (const rep of r.json?.replies ?? []) console.log(`      ${rep.persona} (${rep.model}): ${rep.text.slice(0, 140).replace(/\n/g, ' ')}…`);
  const conv = r.json?.conversation_id;

  r = await tango(user.token, { personas: ['practitioner'], mode: 'converse', lang: 'es', conversation_id: conv,
    text: 'Entonces, ¿cómo lo pruebo en mi clase la próxima semana?' });
  check(r.json?.status === 'ok' && r.json.conversation_id === conv, 'follow-up in Spanish continues the same conversation');
  console.log(`      practitioner: ${(r.json?.replies?.[0]?.text ?? '').slice(0, 140).replace(/\n/g, ' ')}…`);

  r = await tango(user.token, { personas: ['dean'], mode: 'spar', lang: 'en', conversation_id: conv, text: 'One more' });
  check(r.json?.status === 'fallback' && r.json?.reason === 'daily_limit', 'daily limit switches to scripted replies');

  r = await call(`/rest/v1/tango_messages?select=sender,model,cost_usd&conversation_id=eq.${conv}&order=id`, { token: user.token });
  check(r.status === 200 && r.json.length === 6, 'user sees own history (2 questions + 4 replies)', `got ${r.json?.length}`);
  const cost = (r.json ?? []).reduce((s, m) => s + Number(m.cost_usd), 0);
  console.log(`      cost of this test: USD ${cost.toFixed(5)}`);

  r = await call(`/rest/v1/tango_messages?select=id&conversation_id=eq.${conv}`, { token: other.token });
  check(r.status === 200 && r.json.length === 0, 'another user cannot read that history');

  await admin(`/rest/v1/profiles?id=eq.${other.id}`, { method: 'PATCH', body: { role: 'superadmin' } });
  r = await call(`/rest/v1/tango_messages?select=id&conversation_id=eq.${conv}`, { token: other.token });
  check(r.status === 200 && r.json.length === 6, 'a superadmin can read every history');
  await admin(`/rest/v1/profiles?id=eq.${other.id}`, { method: 'PATCH', body: { role: 'user' } });

  r = await call('/rest/v1/tango_messages', { method: 'POST', token: user.token,
    body: { conversation_id: conv, user_id: user.id, sender: 'dean', mode: 'spar', content: 'fake' } });
  check(r.status >= 400, 'users cannot write messages directly');

  // New kinds, with the second user (own daily count)
  await admin('/rest/v1/app_settings?id=eq.true', { method: 'PATCH', body: { tango_daily_limit: 20 } });
  r = await tango(other.token, { kind: 'meeting', personas: ['dean'], mode: 'spar', lang: 'en',
    text: 'Every course should have an AI teaching assistant by 2030.' });
  check(r.json?.status === 'ok' && r.json.replies?.map((x) => x.persona).join(',') === 'dean,researcher,practitioner',
    'Faculty Meeting: the three experts answer in order');
  const later = r.json?.replies?.slice(1) ?? [];
  check(later.some((x) => /Marisol|Tomás|Tomas|Valentina|dean|colleague/i.test(x.text)), 'Faculty Meeting: later experts react to the others');
  for (const rep of r.json?.replies ?? []) console.log(`      meeting ${rep.persona}: ${rep.text.slice(0, 110).replace(/\n/g, ' ')}…`);

  r = await tango(other.token, { kind: 'vision', personas: ['researcher'], lang: 'es', year: '2030',
    text: 'En 2030 cada curso comparte un núcleo común creado con IA y el profesor solo cura el material.' });
  check(r.json?.status === 'ok' && r.json.replies?.length === 1, 'vision comment from one expert');
  console.log(`      vision researcher: ${(r.json?.replies?.[0]?.text ?? '').slice(0, 110).replace(/\n/g, ' ')}…`);
  r = await tango(other.token, { kind: 'vision', personas: ['dean', 'researcher'], lang: 'en', year: '2030', text: 'x' });
  check(r.status === 400, 'vision comment accepts one expert only');

  const topic = 'What should a grade certify: the output, the process, or the judgment behind it?';
  r = await tango(other.token, { kind: 'debate', personas: ['dean'], lang: 'en', text: topic });
  const debate = r.json?.conversation_id;
  check(r.json?.status === 'ok' && debate, 'debate: first turn');
  r = await tango(other.token, { kind: 'debate', personas: ['researcher'], lang: 'en', text: topic, conversation_id: debate });
  check(r.json?.status === 'ok' && r.json.conversation_id === debate, 'debate: second turn continues the same debate');
  console.log(`      debate researcher: ${(r.json?.replies?.[0]?.text ?? '').slice(0, 110).replace(/\n/g, ' ')}…`);
  r = await call(`/rest/v1/tango_messages?select=sender&conversation_id=eq.${debate}&order=id`, { token: other.token });
  check(r.json?.map((m) => m.sender).join(',') === 'user,dean,researcher', 'debate history: question saved once, then each turn');
  r = await call(`/rest/v1/tango_conversations?select=kind&user_id=eq.${other.id}&order=created_at`, { token: other.token });
  check(r.json?.map((c) => c.kind).join(',') === 'meeting,vision,debate', 'conversations are tagged with their kind');

  // Shared visions
  r = await call('/rest/v1/tm_visions', { method: 'POST', token: other.token, prefer: 'return=minimal',
    body: { year: '2030', content: `Test vision ${stamp}`, role: 'Tester', city: 'Santiago' } });
  check(r.status === 201, 'signed-in user can save a vision');
  r = await call('/rest/v1/tm_visions', { method: 'POST', token: other.token,
    body: { year: '2030', content: 'Hidden on purpose', hidden: true } });
  check(r.status >= 400, 'users cannot pick the hidden flag');
  r = await call('/rest/v1/rpc/recent_visions', { method: 'POST', body: { p_limit: 5 } });
  check(r.status === 200 && r.json.some((v) => v.content === `Test vision ${stamp}`) && !('user_id' in (r.json[0] ?? {})),
    'visitors see the latest visions without user ids');
  r = await call('/rest/v1/tm_visions?select=id');
  check(r.status === 401 || (Array.isArray(r.json) && r.json.length === 0), 'visitors cannot read the visions table directly');

  r = await call('/rest/v1/rpc/tango_quota', { method: 'POST', token: user.token, body: { p_user: user.id } });
  check(r.status >= 400, 'quota function is not callable from the browser');
} catch (e) {
  console.error('ERROR', e.message);
  failures++;
} finally {
  await admin('/rest/v1/app_settings?id=eq.true', { method: 'PATCH', body: original });
  for (const id of created) await admin(`/auth/v1/admin/users/${id}`, { method: 'DELETE' });
  const restored = (await admin('/rest/v1/app_settings?select=ai_enabled,tango_daily_limit')).json[0];
  console.log(`cleanup: ${created.length} users deleted (with their history), settings restored ${JSON.stringify(restored)}`);
}
console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL TANGO CHECKS PASSED');
process.exit(failures ? 1 : 0);
