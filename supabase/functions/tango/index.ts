// Tango experts on Claude.
//
// POST /functions/v1/tango   (Authorization: Bearer <user access token>)
// body: { personas: ["dean", ...], mode: "spar" | "converse", text: string, lang: "en" | "es",
//         conversation_id?: uuid }
//
// Checks, in order: signed-in user, valid input, AI switched on, daily limit, monthly budget.
// Then asks each selected expert (each on its own Claude model) in parallel, saves the visitor's
// message and the replies with tokens and cost, and returns the replies.
// When the AI can't be used it answers { status: "fallback", reason } and the page uses scripted replies.

import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { PERSONAS_CONFIG } from '../_shared/personas.ts';

type PersonaId = 'dean' | 'researcher' | 'practitioner';
type Mode = 'spar' | 'converse';

const PERSONA_IDS: PersonaId[] = ['dean', 'researcher', 'practitioner'];
const MAX_TEXT = 1000;
const HISTORY_MESSAGES = 12;
const MAX_OUTPUT_TOKENS = 400;
// Anthropic errors that mean "no money left" (credit balance, spend limit, billing).
const BILLING_ERROR = /credit balance|spend limit|spending limit|billing|insufficient|Anthropic 402/i;

const ALLOWED_ORIGIN = /^(https:\/\/(www\.)?facultyaihub\.com|https:\/\/facultyaihub(-[a-z0-9-]+)?\.vercel\.app|http:\/\/localhost:\d+|http:\/\/127\.0\.0\.1:\d+)$/;

function cors(origin: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGIN.test(origin) ? origin : 'https://facultyaihub.com';
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin), 'Content-Type': 'application/json' },
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Input {
  personas: PersonaId[];
  mode: Mode;
  text: string;
  lang: 'en' | 'es';
  conversation_id: string | null;
}

/** Validates the request body. Returns null when it's not acceptable. */
function parseInput(raw: unknown): Input | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  if (!Array.isArray(b.personas)) return null;
  const personas = [...new Set(b.personas)].filter((p): p is PersonaId => PERSONA_IDS.includes(p as PersonaId));
  if (personas.length === 0 || personas.length !== b.personas.length) return null;
  if (b.mode !== 'spar' && b.mode !== 'converse') return null;
  if (typeof b.text !== 'string') return null;
  const text = b.text.trim();
  if (text.length === 0 || text.length > MAX_TEXT) return null;
  const lang = b.lang === 'es' ? 'es' : 'en';
  let conversation_id: string | null = null;
  if (b.conversation_id != null) {
    if (typeof b.conversation_id !== 'string' || !UUID.test(b.conversation_id)) return null;
    conversation_id = b.conversation_id;
  }
  return { personas: PERSONA_IDS.filter((p) => personas.includes(p)), mode: b.mode, text, lang, conversation_id };
}

const speakerName = (sender: string) =>
  sender === 'user' ? 'Visitor' : PERSONAS_CONFIG.personas[sender as PersonaId]?.name ?? sender;

interface Reply {
  persona: PersonaId;
  text: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
}

async function askExpert(
  apiKey: string, id: PersonaId, input: Input, transcript: string,
): Promise<Reply> {
  const p = PERSONAS_CONFIG.personas[id];
  const others = input.personas.filter((o) => o !== id).map((o) => PERSONAS_CONFIG.personas[o].name);
  const system = [p.prompt, PERSONAS_CONFIG.modes[input.mode], ...PERSONAS_CONFIG.rules].join('\n');
  const content =
    (transcript ? `Conversation so far:\n${transcript}\n\n` : '') +
    (others.length ? `Other experts answering this turn: ${others.join(', ')}.\n` : '') +
    `The visitor now writes (language: ${input.lang === 'es' ? 'Spanish' : 'English'}):\n"""${input.text}"""\n\n` +
    `Reply only as ${p.name}.`;

  const body: Record<string, unknown> = {
    model: p.model,
    max_tokens: MAX_OUTPUT_TOKENS,
    system,
    messages: [{ role: 'user', content }],
  };
  if ('thinking' in p && p.thinking) body.thinking = p.thinking;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${id}: Anthropic ${res.status} ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const text = (data.content ?? [])
    .filter((b: { type: string }) => b.type === 'text')
    .map((b: { text: string }) => b.text)
    .join('\n')
    .trim();
  if (!text) throw new Error(`${id}: empty reply (stop_reason ${data.stop_reason})`);
  const inTok = data.usage?.input_tokens ?? 0;
  const outTok = data.usage?.output_tokens ?? 0;
  const cost = (inTok * p.price_usd_per_mtok.input + outTok * p.price_usd_per_mtok.output) / 1_000_000;
  return { persona: id, text: text.slice(0, 4000), model: p.model, input_tokens: inTok, output_tokens: outTok, cost_usd: cost };
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) });
  if (req.method !== 'POST') return json({ status: 'error', reason: 'method' }, 405, origin);

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')!;
  const anthropicKey = Deno.env.get('ANTHROPIC_API_KEY');
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // 1. Who is asking
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ status: 'error', reason: 'auth' }, 401, origin);
  const { data: auth, error: authError } = await db.auth.getUser(token);
  if (authError || !auth?.user) return json({ status: 'error', reason: 'auth' }, 401, origin);
  const userId = auth.user.id;

  // 2. What they ask
  let input: Input | null = null;
  try { input = parseInput(await req.json()); } catch { input = null; }
  if (!input) return json({ status: 'error', reason: 'input' }, 400, origin);

  // 3. Switches and limits
  const { data: settings, error: settingsError } = await db.from('app_settings').select('*').single();
  if (settingsError || !settings) return json({ status: 'error', reason: 'settings' }, 500, origin);
  if (!settings.ai_enabled || !anthropicKey) return json({ status: 'fallback', reason: 'ai_disabled' }, 200, origin);

  const { data: quota, error: quotaError } = await db.rpc('tango_quota', { p_user: userId }).single();
  if (quotaError || !quota) return json({ status: 'error', reason: 'quota' }, 500, origin);
  if (quota.sent_today >= settings.tango_daily_limit) {
    return json({ status: 'fallback', reason: 'daily_limit', limit: settings.tango_daily_limit }, 200, origin);
  }
  if (Number(quota.spent_this_month) >= Number(settings.monthly_budget_usd)) {
    return json({ status: 'fallback', reason: 'budget' }, 200, origin);
  }

  // 4. Conversation and recent history
  let conversationId = input.conversation_id;
  let transcript = '';
  if (conversationId) {
    const { data: conv } = await db.from('tango_conversations').select('id, user_id').eq('id', conversationId).maybeSingle();
    if (!conv || conv.user_id !== userId) conversationId = null;
  }
  if (conversationId) {
    const { data: recent } = await db.from('tango_messages')
      .select('sender, content').eq('conversation_id', conversationId)
      .order('id', { ascending: false }).limit(HISTORY_MESSAGES);
    transcript = (recent ?? []).reverse().map((m) => `[${speakerName(m.sender)}]: ${m.content}`).join('\n');
  }

  // 5. Ask the experts in parallel
  const results = await Promise.allSettled(input.personas.map((id) => askExpert(anthropicKey, id, input!, transcript)));
  const replies = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  const failed = input.personas.filter((_, i) => results[i].status === 'rejected');
  results.forEach((r) => { if (r.status === 'rejected') console.error(String(r.reason)); });
  if (replies.length === 0) {
    // Out of Anthropic credits or over the workspace spend limit: same message as our own budget cap.
    const outOfCredit = results.some((r) => r.status === 'rejected' && BILLING_ERROR.test(String(r.reason)));
    return json({ status: 'fallback', reason: outOfCredit ? 'budget' : 'ai_error' }, 200, origin);
  }

  // 6. Save
  if (!conversationId) {
    const { data: conv, error } = await db.from('tango_conversations')
      .insert({ user_id: userId, title: input.text.slice(0, 120), mode: input.mode, lang: input.lang })
      .select('id').single();
    if (error || !conv) return json({ status: 'error', reason: 'save' }, 500, origin);
    conversationId = conv.id;
  } else {
    await db.from('tango_conversations').update({ updated_at: new Date().toISOString(), mode: input.mode })
      .eq('id', conversationId);
  }
  const rows = [
    // Every row lists every column: in a bulk insert, a missing column becomes NULL, not its default.
    { conversation_id: conversationId, user_id: userId, sender: 'user', mode: input.mode, content: input.text,
      model: null, input_tokens: null, output_tokens: null, cost_usd: 0 },
    ...replies.map((r) => ({
      conversation_id: conversationId, user_id: userId, sender: r.persona, mode: input!.mode, content: r.text,
      model: r.model, input_tokens: r.input_tokens, output_tokens: r.output_tokens, cost_usd: r.cost_usd,
    })),
  ];
  const { error: saveError } = await db.from('tango_messages').insert(rows);
  if (saveError) {
    // Without a saved record the daily limit and budget can't be enforced: don't hand out the replies.
    console.error('save messages', saveError.message);
    return json({ status: 'error', reason: 'save' }, 500, origin);
  }

  return json({
    status: 'ok',
    conversation_id: conversationId,
    replies: replies.map((r) => ({ persona: r.persona, text: r.text, model: r.model })),
    failed,
    remaining: Math.max(0, settings.tango_daily_limit - quota.sent_today - 1),
  }, 200, origin);
});
