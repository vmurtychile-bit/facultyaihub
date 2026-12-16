// End-to-end checks for the Talk forum and the Time Machine pictures, against the hosted project.
//
// Usage (Node 18+):
//   SUPABASE_SECRET_KEY=sb_secret_... node tests/forum-images.test.mjs
//
// Creates a temporary user and a temporary admin, switches the AI on for the test (then restores the
// settings), asks for a few expert turns (cost: about one US cent) and deletes everything it created.
// Picture generation is only checked up to the provider: with no MISTRAL_API_KEY it must refuse cleanly.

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
const fn = (name, token, body) => call(`/functions/v1/${name}`, { method: 'POST', token, body });

const stamp = Date.now();
const created = [];
const talkIds = [];
async function makeUser(label, role) {
  const email = `fah-forum-${label}-${stamp}@example.com`;
  const password = `Test${stamp}abc`;
  const r = await admin('/auth/v1/admin/users', { method: 'POST', body: { email, password, email_confirm: true, user_metadata: { display_name: `Test ${label}` } } });
  created.push(r.json.id);
  if (role) await admin(`/rest/v1/profiles?id=eq.${r.json.id}`, { method: 'PATCH', body: { role } });
  const s = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
  return { id: r.json.id, token: s.json.access_token };
}

const original = (await admin('/rest/v1/app_settings?select=ai_enabled,talk_turns_daily_limit,images_daily_limit')).json[0];
try {
  const user = await makeUser('user');
  const boss = await makeUser('admin', 'admin');
  await admin('/rest/v1/app_settings?id=eq.true', { method: 'PATCH', body: { ai_enabled: true, talk_turns_daily_limit: 2, images_daily_limit: 3 } });

  // ---- Talk forum ----
  let r = await call('/rest/v1/talk_messages?select=id&question_id=eq.1');
  check(r.status === 200 && Array.isArray(r.json), 'visitors read the forum without signing in');
  r = await call('/rest/v1/talk_messages', { method: 'POST', body: { question_id: 1, content: 'anon' } });
  check(r.status >= 400, 'visitors cannot post');

  r = await call('/rest/v1/talk_messages?select=id,sender,author_name,user_id', { method: 'POST', token: user.token, prefer: 'return=representation',
    body: { question_id: 1, content: `Test comment ${stamp}: process portfolios beat final plans.` } });
  const mine = r.json?.[0];
  if (mine) talkIds.push(mine.id);
  check(r.status === 201 && mine?.sender === 'person' && mine?.author_name === 'Test user' && mine?.user_id === user.id,
    'a user posts a comment; name and author come from the database');
  r = await call('/rest/v1/talk_messages', { method: 'POST', token: user.token, body: { question_id: 1, content: 'fake', sender: 'dean' } });
  check(r.status >= 400, 'a user cannot post as a synthetic expert');

  r = await fn('tango', null, { kind: 'forum', question_id: 1, personas: ['dean'], lang: 'en' });
  check(r.status === 401, 'expert turn without signing in is rejected');
  r = await fn('tango', user.token, { kind: 'forum', question_id: 1, personas: ['practitioner'], lang: 'en' });
  const turn = r.json?.message;
  if (turn) talkIds.push(turn.id);
  check(r.json?.status === 'ok' && turn?.sender === 'practitioner' && turn?.author_name === 'Valentina Moreau', 'a user asks for one expert turn');
  console.log(`      practitioner: ${(turn?.content ?? '').slice(0, 140).replace(/\n/g, ' ')}…`);
  check(/Test user/i.test(turn?.content ?? ''), 'the expert reads the thread and answers the person by name');
  r = await fn('tango', user.token, { kind: 'forum', question_id: 1, personas: ['dean'], lang: 'en' });
  if (r.json?.message) talkIds.push(r.json.message.id);
  r = await fn('tango', user.token, { kind: 'forum', question_id: 1, personas: ['researcher'], lang: 'en' });
  check(r.json?.status === 'fallback' && r.json?.reason === 'daily_limit', 'daily limit for expert turns in Talk');

  const run = crypto.randomUUID();
  r = await fn('tango', user.token, { kind: 'forum_auto', question_id: 2, run_id: run, personas: ['dean'], lang: 'en' });
  check(r.status === 403, 'a user cannot use the continuous mode, even calling the function directly');
  r = await fn('tango', boss.token, { kind: 'forum_auto', question_id: 2, personas: ['researcher'], lang: 'en' });
  check(r.status === 400, 'continuous mode needs a run id');
  r = await fn('tango', boss.token, { kind: 'forum_auto', question_id: 2, run_id: run, personas: ['researcher'], lang: 'en' });
  if (r.json?.message) talkIds.push(r.json.message.id);
  check(r.json?.status === 'ok' && r.json.message?.question_id === 2 && r.json.run_turns === 1, 'an admin takes a continuous-mode turn');
  r = await fn('tango', boss.token, { kind: 'forum', question_id: 999, personas: ['dean'], lang: 'en' });
  check(r.status === 400, 'expert turns only on approved questions');

  r = await call(`/rest/v1/talk_messages?id=eq.${turn?.id}`, { method: 'DELETE', token: user.token, prefer: 'return=representation' });
  check(Array.isArray(r.json) && r.json.length === 0, 'a user cannot delete an expert message');
  r = await call(`/rest/v1/talk_messages?id=eq.${mine?.id}`, { method: 'DELETE', token: boss.token, prefer: 'return=representation' });
  check(Array.isArray(r.json) && r.json.length === 1, 'an admin deletes any message');
  r = await call('/rest/v1/talk_messages?select=id', { method: 'POST', token: user.token, prefer: 'return=representation', body: { question_id: 3, content: 'mine' } });
  const mine2 = r.json?.[0]?.id; if (mine2) talkIds.push(mine2);
  r = await call(`/rest/v1/talk_messages?id=eq.${mine2}`, { method: 'DELETE', token: user.token, prefer: 'return=representation' });
  check(Array.isArray(r.json) && r.json.length === 1, 'a user deletes their own comment');

  const a = await call('/rest/v1/talk_messages?select=id,content&question_id=eq.1&order=created_at');
  const b = await call('/rest/v1/talk_messages?select=id,content&question_id=eq.1&order=created_at', { token: boss.token });
  check(JSON.stringify(a.json) === JSON.stringify(b.json), 'a visitor and a signed-in admin see the same thread');

  // ---- Time Machine pictures ----
  r = await call('/rest/v1/tm_visions?select=id,image_status', { method: 'POST', token: user.token, prefer: 'return=representation',
    body: { year: '2030', content: `Test vision ${stamp}: every course shares one AI core.`, role: 'Tester', city: 'Santiago' } });
  const vision = r.json?.[0];
  check(r.status === 201 && vision?.id && vision.image_status === 'none', 'a user saves a vision and gets its id');
  r = await fn('future-image', null, { vision_id: vision?.id });
  check(r.status === 401, 'pictures without signing in are rejected');
  r = await fn('future-image', boss.token, { vision_id: vision?.id });
  check(r.status === 404, "nobody can render someone else's vision");
  r = await fn('future-image', user.token, { vision_id: vision?.id });
  const providerMissing = r.json?.reason === 'image_provider_missing';
  check(r.json?.status === 'ok' || (r.json?.status === 'fallback' && ['image_provider_missing', 'image_error'].includes(r.json.reason)),
    'the owner asks for the pictures', JSON.stringify(r.json));
  r = await call('/rest/v1/tm_visions', { method: 'PATCH', token: user.token, body: { image_status: 'ready' }, prefer: 'return=representation' });
  check(r.status >= 400 || (Array.isArray(r.json) && r.json.length === 0), 'users cannot mark pictures as ready themselves');

  // More than 10 visions: the list stays newest first
  const many = Array.from({ length: 12 }, (_, i) => ({ year: '2030', content: `Bulk vision ${i + 1} ${stamp}`, role: 'Tester' }));
  await call('/rest/v1/tm_visions', { method: 'POST', token: user.token, prefer: 'return=minimal', body: many });
  r = await call('/rest/v1/rpc/recent_visions', { method: 'POST', body: { p_limit: 30 } });
  const bulk = (r.json ?? []).filter((v) => v.content.includes(String(stamp)));
  check(bulk.length === 13 && bulk[0].content.startsWith('Bulk vision 12') && 'image_status' in bulk[0] && !('user_id' in bulk[0]),
    'recent_visions lists more than 10, newest first, with picture status and no user ids', `got ${bulk.length}`);
  r = await call(`/rest/v1/tm_visions?content=like.Bulk*${stamp}`, { method: 'DELETE', token: boss.token, prefer: 'return=representation' });
  check(Array.isArray(r.json) && r.json.length === 12, 'an admin deletes visions');
  if (providerMissing) console.log('      note: MISTRAL_API_KEY is not set, so no pictures were generated.');
} catch (e) {
  console.error('ERROR', e.message);
  failures++;
} finally {
  await admin('/rest/v1/app_settings?id=eq.true', { method: 'PATCH', body: original });
  if (talkIds.length) await admin(`/rest/v1/talk_messages?id=in.(${talkIds.join(',')})`, { method: 'DELETE' });
  await admin(`/rest/v1/talk_messages?requested_by=in.(${created.join(',')})`, { method: 'DELETE' });
  for (const id of created) await admin(`/auth/v1/admin/users/${id}`, { method: 'DELETE' });
  const restored = (await admin('/rest/v1/app_settings?select=ai_enabled,talk_turns_daily_limit,images_daily_limit')).json[0];
  console.log(`cleanup: ${created.length} users deleted (with their visions and comments), settings restored ${JSON.stringify(restored)}`);
}
console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL FORUM AND PICTURE CHECKS PASSED');
process.exit(failures ? 1 : 0);
