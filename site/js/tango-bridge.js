// Connects Vik's designed pages (webpages/*.dc.html) to the backend: the synthetic experts on Claude
// (Tango, Time Machine, Talk) and the shared Time Machine visions.
// Pages check window.FAH.tango: when it's missing (for example in Claude Design) or the visitor isn't
// signed in, they keep their scripted behaviour.

import { supabase } from './supabase.js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';

const state = { ready: false, signedIn: false };

async function refresh() {
  const { data } = await supabase.auth.getSession();
  state.signedIn = Boolean(data.session);
  state.ready = true;
  window.dispatchEvent(new Event('fah:tango-auth'));
}

/**
 * Asks the experts. kind: 'chat' | 'meeting' | 'vision' | 'debate' (see supabase/functions/tango).
 * Resolves to { status: 'ok', conversation_id, replies, failed, remaining }, { status: 'fallback', reason }
 * or { status: 'error', reason }. Never throws.
 */
async function send({ kind = 'chat', personas, mode, text, lang, year, conversationId }) {
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return { status: 'fallback', reason: 'signed_out' };
    const res = await fetch(`${SUPABASE_URL}/functions/v1/tango`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ kind, personas, mode, text, lang, year, conversation_id: conversationId || null }),
    });
    const body = await res.json().catch(() => ({}));
    return body && body.status ? body : { status: 'error', reason: `http_${res.status}` };
  } catch (e) {
    return { status: 'error', reason: 'network' };
  }
}

/** Calls an Edge Function as the signed-in user. Never throws. */
async function callFunction(name, body) {
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return { status: 'fallback', reason: 'signed_out' };
    const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${data.session.access_token}`, apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const out = await res.json().catch(() => ({}));
    return out && out.status ? out : { status: 'error', reason: `http_${res.status}` };
  } catch (e) {
    return { status: 'error', reason: 'network' };
  }
}

// ---- Time Machine visions and their AI pictures ----

/** Public URL of a picture stored in the vision-images bucket. */
const imageUrl = (path) => `${SUPABASE_URL}/storage/v1/object/public/vision-images/${path}`;

/** Latest visions (anyone can read them), each with picture URLs when ready. Resolves to null on error. */
async function recentVisions(limit = 30) {
  const { data, error } = await supabase.rpc('recent_visions', { p_limit: limit });
  if (error || !data) return null;
  return data.map((v) => ({
    ...v,
    pictures: v.image_status === 'ready' && v.images
      ? { aerial: imageUrl(v.images.aerial), building: imageUrl(v.images.building), classroom: imageUrl(v.images.classroom) }
      : null,
  }));
}

/** Saves a vision for the signed-in user. Resolves to its id, or null. */
async function saveVision({ year, content, role, city }) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return null;
  const { data: rows, error } = await supabase.from('tm_visions').insert({
    year, content: content.slice(0, 1200), role: (role || '').slice(0, 80) || null, city: (city || '').slice(0, 80) || null,
  }).select('id');
  return error || !rows || !rows.length ? null : rows[0].id;
}

/** Asks the server to draw the three pictures of a vision (once). See supabase/functions/future-image. */
const renderVision = (visionId) => callFunction('future-image', { vision_id: visionId });

// ---- Talk forum ----

let meCache = null;
/** The signed-in user's id and role, or null. */
async function me() {
  const { data } = await supabase.auth.getSession();
  if (!data.session) { meCache = null; return null; }
  if (meCache && meCache.id === data.session.user.id) return meCache;
  const { data: p } = await supabase.from('profiles').select('id, role, display_name').eq('id', data.session.user.id).maybeSingle();
  meCache = p || { id: data.session.user.id, role: 'user' };
  return meCache;
}

/** All messages of the three Talk threads, oldest first. Resolves to null on error. */
async function talkThreads() {
  const { data, error } = await supabase.from('talk_messages')
    .select('id, question_id, sender, user_id, author_name, content, model, created_at')
    .order('created_at', { ascending: true }).limit(600);
  return error ? null : data;
}

/** Posts the signed-in user's comment. Resolves to true when saved. */
async function postComment(questionId, content) {
  const { error } = await supabase.from('talk_messages').insert({ question_id: questionId, content: content.slice(0, 2000) });
  return !error;
}

/** Deletes a message (own comment, or any message for admins). Resolves to true when it was deleted. */
async function deleteMessage(id) {
  const { data, error } = await supabase.from('talk_messages').delete().eq('id', id).select('id');
  return !error && Array.isArray(data) && data.length === 1;
}

/** One expert turn in a Talk thread. auto=true is the admin-only continuous mode. */
const forumTurn = ({ questionId, persona, lang, auto }) =>
  callFunction('tango', { kind: auto ? 'forum_auto' : 'forum', question_id: questionId, personas: [persona], lang });

window.FAH = window.FAH || {};
window.FAH.tango = {
  get ready() { return state.ready; },
  get signedIn() { return state.signedIn; },
  send,
  recentVisions,
  saveVision,
  renderVision,
  me,
  talkThreads,
  postComment,
  deleteMessage,
  forumTurn,
};

supabase.auth.onAuthStateChange(() => { meCache = null; refresh(); });
refresh();
