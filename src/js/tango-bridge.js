// Connects the Tango page (Vik's design, webpages/Tango.dc.html) to the backend.
// The page checks window.FAH.tango: when it's missing (for example in Claude Design) or the visitor
// isn't signed in, the page keeps using its scripted replies.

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
 * Sends a message to the selected experts.
 * Resolves to the function's answer: { status: 'ok', conversation_id, replies, failed, remaining }
 * or { status: 'fallback', reason } or { status: 'error', reason }. Never throws.
 */
async function send({ personas, mode, text, lang, conversationId }) {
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
      body: JSON.stringify({ personas, mode, text, lang, conversation_id: conversationId || null }),
    });
    const body = await res.json().catch(() => ({}));
    return body && body.status ? body : { status: 'error', reason: `http_${res.status}` };
  } catch (e) {
    return { status: 'error', reason: 'network' };
  }
}

window.FAH = window.FAH || {};
window.FAH.tango = {
  get ready() { return state.ready; },
  get signedIn() { return state.signedIn; },
  send,
};

supabase.auth.onAuthStateChange(() => refresh());
refresh();
