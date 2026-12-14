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

/** Latest visions written on the Time Machine (anyone can read them). Resolves to [] on error. */
async function recentVisions(limit = 5) {
  const { data, error } = await supabase.rpc('recent_visions', { p_limit: limit });
  return error || !data ? [] : data;
}

/** Saves a vision for the signed-in user. Resolves to true when saved. */
async function saveVision({ year, content, role, city }) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return false;
  const { error } = await supabase.from('tm_visions').insert({
    year, content: content.slice(0, 1200), role: (role || '').slice(0, 80) || null, city: (city || '').slice(0, 80) || null,
  });
  return !error;
}

window.FAH = window.FAH || {};
window.FAH.tango = {
  get ready() { return state.ready; },
  get signedIn() { return state.signedIn; },
  send,
  recentVisions,
  saveVision,
};

supabase.auth.onAuthStateChange(() => refresh());
refresh();
