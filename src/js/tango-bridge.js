// Connects Vik's designed pages (webpages/*.dc.html) to the backend: the synthetic experts on Claude
// (Tango, Time Machine, Talk), the shared Time Machine visions and the Talk forum.
// Pages check window.FAH.tango: when it's missing (for example in Claude Design) they keep their demo behaviour.
//
// How the pages learn about the session (fixed 15 Dec 2026, see docs/operations.md "Session on the pages"):
// - The session arrives with supabase-js's auth event. Nothing here waits on Supabase inside that event,
//   and no check can wait forever: after 8 seconds the bridge reports a connection problem instead.
// - "fah:tango-load" fires as soon as the bridge exists, so public data (forum, visions) loads for everyone.
// - "fah:tango-auth" fires every time the session state is known or changes.
// - Every action checks the session again at that moment, so a page never acts on a stale "signed out".

import { supabase, checkSession, withTimeout } from './supabase.js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';

const state = { ready: false, signedIn: false, problem: '' };
let session = null;

function announce() { window.dispatchEvent(new Event('fah:tango-auth')); }

function setSession(s) {
  const was = state.ready && state.signedIn;
  session = s || null;
  state.signedIn = Boolean(session);
  state.ready = true;
  state.problem = '';
  if (!was || !state.signedIn) meCache = null;
  announce();
}

/** Session right now (re-checked, never waits more than 8 s). */
async function currentSession() {
  const { session: s, timedOut } = await checkSession(8000);
  if (timedOut) { state.problem = 'session_timeout'; state.ready = true; announce(); return session; }
  if (Boolean(s) !== state.signedIn || !state.ready) setSession(s); else session = s;
  return s;
}

const FN_TIMEOUT_MS = 60000;

/** Calls an Edge Function as the signed-in user. Never throws, never waits forever. */
async function callFunction(name, body) {
  try {
    const s = await currentSession();
    if (!s) return { status: 'fallback', reason: 'signed_out' };
    const res = await withTimeout(fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.access_token}`, apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }), FN_TIMEOUT_MS, null);
    if (!res) return { status: 'error', reason: 'timeout' };
    const out = await res.json().catch(() => ({}));
    if (res.status === 401) return { status: 'error', reason: 'session_expired' };
    return out && out.status ? out : { status: 'error', reason: `http_${res.status}` };
  } catch (e) {
    return { status: 'error', reason: 'network' };
  }
}

/**
 * Asks the experts. kind: 'chat' | 'meeting' | 'vision' (see supabase/functions/tango).
 * Resolves to { status: 'ok', conversation_id, replies, failed, remaining }, { status: 'fallback', reason }
 * or { status: 'error', reason }. Never throws.
 */
const send = ({ kind = 'chat', personas, mode, text, lang, year, conversationId }) =>
  callFunction('tango', { kind, personas, mode, text, lang, year, conversation_id: conversationId || null });

// ---- Time Machine visions and their AI pictures ----

/** Public URL of a picture stored in the vision-images bucket. */
const imageUrl = (path) => `${SUPABASE_URL}/storage/v1/object/public/vision-images/${path}`;

/** Latest visions (anyone can read them), each with picture URLs when ready. Resolves to null on error. */
async function recentVisions(limit = 30) {
  const res = await withTimeout(supabase.rpc('recent_visions', { p_limit: limit }), 15000, null);
  if (!res || res.error || !res.data) return null;
  return res.data.map((v) => ({
    ...v,
    pictures: v.image_status === 'ready' && v.images
      ? { aerial: imageUrl(v.images.aerial), building: imageUrl(v.images.building), classroom: imageUrl(v.images.classroom) }
      : null,
  }));
}

/** Saves a vision for the signed-in user. Resolves to { id } or { error: 'signed_out' | 'save' }. */
async function saveVision({ year, content, role, city }) {
  const s = await currentSession();
  if (!s) return { error: 'signed_out' };
  const { data: rows, error } = await supabase.from('tm_visions').insert({
    year, content: content.slice(0, 1200), role: (role || '').slice(0, 80) || null, city: (city || '').slice(0, 80) || null,
  }).select('id');
  return error || !rows || !rows.length ? { error: 'save' } : { id: rows[0].id };
}

/** Asks the server to draw the three pictures of a vision (once). See supabase/functions/future-image. */
const renderVision = (visionId) => callFunction('future-image', { vision_id: visionId });

// ---- Talk forum ----

let meCache = null;
/** The signed-in user's id and role, or null. */
async function me() {
  const s = await currentSession();
  if (!s) { meCache = null; return null; }
  if (meCache && meCache.id === s.user.id) return meCache;
  const { data: p } = await supabase.from('profiles').select('id, role, display_name').eq('id', s.user.id).maybeSingle();
  meCache = p || { id: s.user.id, role: 'user' };
  return meCache;
}

/** Forum questions (approved), oldest first. Resolves to null on error. */
async function talkQuestions() {
  const res = await withTimeout(supabase.from('talk_questions')
    .select('id, title, body, lang, suggested_by_name, created_at').eq('status', 'approved').order('id', { ascending: true }), 15000, null);
  return !res || res.error ? null : res.data;
}

/** All messages of the forum threads, oldest first. Resolves to null on error. */
async function talkThreads() {
  const res = await withTimeout(supabase.from('talk_messages')
    .select('id, question_id, sender, user_id, author_name, content, model, created_at')
    .order('created_at', { ascending: true }).limit(1000), 15000, null);
  return !res || res.error ? null : res.data;
}

/** Posts the signed-in user's comment. Resolves to 'ok', 'signed_out' or 'error'. */
async function postComment(questionId, content) {
  const s = await currentSession();
  if (!s) return 'signed_out';
  const { error } = await supabase.from('talk_messages').insert({ question_id: questionId, content: content.slice(0, 2000) });
  if (error) console.warn('facultyaihub: comment not saved', error.code, error.message);
  return error ? 'error' : 'ok';
}

/** Suggests a new forum topic (an admin approves it in /admin). Resolves to 'ok', 'signed_out' or 'error'. */
async function suggestTopic({ title, body, lang }) {
  const s = await currentSession();
  if (!s) return 'signed_out';
  const { error } = await supabase.from('talk_questions').insert({ title: title.slice(0, 160), body: body.slice(0, 600), lang: lang === 'es' ? 'es' : 'en' });
  if (error) console.warn('facultyaihub: topic not saved', error.code, error.message);
  return error ? 'error' : 'ok';
}

/** Deletes a message (own comment, or any message for admins). Resolves to true when it was deleted. */
async function deleteMessage(id) {
  const { data, error } = await supabase.from('talk_messages').delete().eq('id', id).select('id');
  return !error && Array.isArray(data) && data.length === 1;
}

/** One expert turn in a Talk thread. */
const forumTurn = ({ questionId, persona, lang }) =>
  callFunction('tango', { kind: 'forum', question_id: questionId, personas: [persona], lang });

window.FAH = window.FAH || {};
window.FAH.tango = {
  get ready() { return state.ready; },
  get signedIn() { return state.signedIn; },
  /** '' or 'session_timeout' (the browser didn't answer the session check). */
  get problem() { return state.problem; },
  send,
  recentVisions,
  saveVision,
  renderVision,
  me,
  talkQuestions,
  talkThreads,
  postComment,
  suggestTopic,
  deleteMessage,
  forumTurn,
};
window.dispatchEvent(new Event('fah:tango-load'));

// The auth event carries the session: use it as is (no Supabase calls inside the callback).
supabase.auth.onAuthStateChange((_event, s) => setSession(s));
// Backup in case the first event never comes.
setTimeout(() => { if (!state.ready) currentSession(); }, 4000);
// Safari restores pages from the Back/Forward cache without running them again: check the session when shown.
window.addEventListener('pageshow', (e) => { if (e.persisted) currentSession(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.ready) currentSession(); });
