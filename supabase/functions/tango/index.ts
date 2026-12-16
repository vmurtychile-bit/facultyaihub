// The synthetic experts on Claude: Tango chat, Faculty Meeting, Time Machine vision comments and Talk debates.
//
// POST /functions/v1/tango   (Authorization: Bearer <user access token>)
// body: {
//   kind?: "chat" | "meeting" | "vision" | "debate"   (default "chat")
//   personas: ["dean" | "researcher" | "practitioner", ...]
//   mode?: "spar" | "converse"          (chat and meeting)
//   text: string                        (chat/meeting: the visitor's message; vision: the vision; debate: the question)
//   lang: "en" | "es"
//   year?: "2026" | "2030" | ...         (vision)
//   conversation_id?: uuid              (continue a conversation or a debate)
// }
//
// Kinds:
//   chat     one or more experts answer the visitor, in parallel.
//   meeting  the three experts answer one after another, each reading what the others just said.
//   vision   one expert comments on a vision written on the Time Machine page.
//   debate   one expert takes the next turn of a debate among the experts (the page asks for turn after turn).
//   forum    Talk: one expert adds one message to a question's public thread (body: question_id, personas: [one]).
//   forum_auto  same, for the continuous mode in Admin. Only admins and superadmins (checked here, not in the page).
//               body also has run_id (uuid): a run stops by itself after app_settings.auto_turns_per_run turns.
//   ("debate", the Talk chats of v0.4.0 that kept running in the visitor's browser, is no longer accepted.)
//
// Every AI call is logged in ai_usage (tokens, cost) and counts toward app_settings.ai_calls_daily_limit for the
// whole site; continuous mode also has auto_turns_daily_limit.
//
// Checks, in order: signed-in user, valid input, AI switched on, daily limit (AI replies), monthly budget.
// Every message is saved with model, tokens and cost. When the AI can't be used the answer is
// { status: "fallback", reason } and the page falls back (scripted replies or a notice).

import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { PERSONAS_CONFIG } from '../_shared/personas.ts';

type PersonaId = 'dean' | 'researcher' | 'practitioner';
type Kind = 'chat' | 'meeting' | 'vision' | 'debate' | 'forum' | 'forum_auto';

const PERSONA_IDS: PersonaId[] = ['dean', 'researcher', 'practitioner'];
const KINDS: Kind[] = ['chat', 'meeting', 'vision', 'forum', 'forum_auto'];
const FORUM_KINDS: Kind[] = ['forum', 'forum_auto'];
const MAX_TEXT = 1500;
const HISTORY_MESSAGES = 12;
// Room for the model's own thinking plus a 2-4 sentence reply. With 400, Haiku 5.5 sometimes spent the whole
// budget thinking on long Faculty Meeting turns and returned no text (stop_reason max_tokens).
const MAX_OUTPUT_TOKENS = 1200;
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
  kind: Kind;
  personas: PersonaId[];
  mode: 'spar' | 'converse';
  text: string;
  lang: 'en' | 'es';
  year: string | null;
  conversation_id: string | null;
  question_id: number | null;
  run_id: string | null;
}

/** Validates the request body. Returns null when it's not acceptable. */
function parseInput(raw: unknown): Input | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  const kind = (b.kind ?? 'chat') as Kind;
  if (!KINDS.includes(kind)) return null;
  if (!Array.isArray(b.personas)) return null;
  const asked = [...new Set(b.personas)];
  if (asked.length === 0 || asked.some((p) => !PERSONA_IDS.includes(p as PersonaId))) return null;
  let personas = PERSONA_IDS.filter((p) => asked.includes(p));
  if (kind === 'meeting') personas = [...PERSONA_IDS];
  if ((kind === 'vision' || kind === 'debate' || FORUM_KINDS.includes(kind)) && personas.length !== 1) return null;
  let question_id: number | null = null;
  if (FORUM_KINDS.includes(kind)) {
    question_id = Number(b.question_id);
    if (!Number.isInteger(question_id) || question_id < 1) return null;
    b.text = '(question)';  // replaced by the approved question from the database, never the page's copy
  }
  let run_id: string | null = null;
  if (kind === 'forum_auto') {
    if (typeof b.run_id !== 'string' || !UUID.test(b.run_id)) return null;
    run_id = b.run_id;
  }

  const mode = b.mode === 'converse' ? 'converse' : 'spar';
  if ((kind === 'chat' || kind === 'meeting') && b.mode !== 'spar' && b.mode !== 'converse') return null;
  if (typeof b.text !== 'string') return null;
  const text = b.text.trim();
  if (text.length === 0 || text.length > MAX_TEXT) return null;
  const lang = b.lang === 'es' ? 'es' : 'en';
  let year: string | null = null;
  if (kind === 'vision') {
    if (typeof b.year !== 'string' || !/^20\d\d$/.test(b.year)) return null;
    year = b.year;
  }
  let conversation_id: string | null = null;
  if (b.conversation_id != null) {
    if (typeof b.conversation_id !== 'string' || !UUID.test(b.conversation_id)) return null;
    conversation_id = b.conversation_id;
  }
  return { kind, personas, mode, text, lang, year, conversation_id, question_id, run_id };
}

/** Value stored in the "mode" column: the stance for chats and meetings, the kind otherwise. */
const storedMode = (input: Input) => (input.kind === 'vision' || input.kind === 'debate' ? input.kind : input.mode);
const speakerOf = (m: { sender: string; author_name?: string }) => (m.sender === 'person' ? (m.author_name || 'Participant') : speakerName(m.sender));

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

/** Builds the system instructions and the message for one expert. */
function buildPrompt(id: PersonaId, input: Input, transcript: string): { system: string; content: string } {
  const p = PERSONAS_CONFIG.personas[id];
  const M = PERSONAS_CONFIG.modes;
  const language = input.lang === 'es' ? 'Spanish' : 'English';
  const others = PERSONA_IDS.filter((o) => o !== id).map((o) => PERSONAS_CONFIG.personas[o].name);
  const history = transcript ? `Conversation so far:\n${transcript}\n\n` : '';
  let modeText: string;
  let content: string;

  if (FORUM_KINDS.includes(input.kind)) {
    modeText = M.forum.replace('{question}', input.text).replace('{others}', others.join(' and '));
    content = (transcript ? `${history}It is your turn in the thread.` : 'The thread is empty: open it with your position.') +
      ` Write in the language of the latest message (${language} if there is none). Reply only as ${p.name}.`;
  } else if (input.kind === 'vision') {
    modeText = M.vision.replace('{year}', input.year ?? '');
    content = `The visitor's vision for ${input.year} (reply in ${language}):\n"""${input.text}"""\n\nReply only as ${p.name}.`;
  } else if (input.kind === 'debate') {
    modeText = M.debate.replace('{topic}', input.text).replace('{others}', others.join(' and '));
    content = (transcript
      ? `${history}It is now your turn.`
      : 'Nobody has spoken yet: open the discussion with your position.') +
      ` Write in ${language}. Reply only as ${p.name}.`;
  } else {
    modeText = M[input.mode] + (input.kind === 'meeting' ? '\n' + M.meeting.replace('{others}', others.join(' and ')) : '');
    const sameTurn = input.kind === 'meeting' ? '' :
      (input.personas.length > 1 ? `Other experts answering this turn: ${others.filter((n) => input.personas.some((q) => PERSONAS_CONFIG.personas[q].name === n)).join(', ')}.\n` : '');
    content = history + sameTurn +
      `The visitor writes (language: ${language}):\n"""${input.text}"""\n\nReply only as ${p.name}.`;
  }
  return { system: [p.prompt, modeText, ...PERSONAS_CONFIG.rules].join('\n'), content };
}

async function askExpert(apiKey: string, id: PersonaId, input: Input, transcript: string): Promise<Reply> {
  const p = PERSONAS_CONFIG.personas[id];
  const { system, content } = buildPrompt(id, input, transcript);
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: p.model, max_tokens: MAX_OUTPUT_TOKENS, system, messages: [{ role: 'user', content }] }),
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

type Db = ReturnType<typeof createClient>;

/** Logs one AI call (ok or failed) in ai_usage. */
async function logUsage(db: Db, row: { kind: string; user_id: string; run_id?: string | null; model?: string | null;
  input_tokens?: number; output_tokens?: number; cost_usd?: number; ok: boolean }) {
  const { error } = await db.from('ai_usage').insert({ fn: 'tango', images: 0, run_id: null, model: null,
    input_tokens: 0, output_tokens: 0, cost_usd: 0, ...row });
  if (error) console.error('log usage', error.message);
}

/** askExpert, logged. */
async function askLogged(db: Db, apiKey: string, id: PersonaId, input: Input, transcript: string, userId: string): Promise<Reply> {
  try {
    const r = await askExpert(apiKey, id, input, transcript);
    await logUsage(db, { kind: input.kind, user_id: userId, run_id: input.run_id, model: r.model,
      input_tokens: r.input_tokens, output_tokens: r.output_tokens, cost_usd: r.cost_usd, ok: true });
    return r;
  } catch (e) {
    await logUsage(db, { kind: input.kind, user_id: userId, run_id: input.run_id, model: PERSONAS_CONFIG.personas[id].model, ok: false });
    throw e;
  }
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
  const { data: caps, error: capsError } = await db.rpc('ai_caps', { p_run: input.run_id }).single();
  if (capsError || !caps) return json({ status: 'error', reason: 'quota' }, 500, origin);
  if (caps.site_today + input.personas.length > settings.ai_calls_daily_limit) {
    return json({ status: 'fallback', reason: 'global_limit', limit: settings.ai_calls_daily_limit }, 200, origin);
  }

  // Talk forum: its own permissions, limits and table.
  if (FORUM_KINDS.includes(input.kind)) {
    if (input.kind === 'forum_auto') {
      const { data: profile } = await db.from('profiles').select('role').eq('id', userId).maybeSingle();
      if (!profile || (profile.role !== 'admin' && profile.role !== 'superadmin')) {
        return json({ status: 'error', reason: 'forbidden' }, 403, origin);
      }
      // The continuous mode stops by itself: per run, and per day for the whole site.
      if (caps.run_turns >= settings.auto_turns_per_run) {
        return json({ status: 'fallback', reason: 'auto_run_limit', limit: settings.auto_turns_per_run }, 200, origin);
      }
      if (caps.auto_today >= settings.auto_turns_daily_limit) {
        return json({ status: 'fallback', reason: 'auto_daily_limit', limit: settings.auto_turns_daily_limit }, 200, origin);
      }
    }
    const { data: question } = await db.from('talk_questions')
      .select('id, title, body').eq('id', input.question_id).eq('status', 'approved').maybeSingle();
    if (!question) return json({ status: 'error', reason: 'input' }, 400, origin);
    input.text = `${question.title}: ${question.body}`;
    if (!settings.ai_enabled || !anthropicKey) return json({ status: 'fallback', reason: 'ai_disabled' }, 200, origin);
    const { data: tq } = await db.rpc('talk_quota', { p_user: userId }).single();
    if (!tq) return json({ status: 'error', reason: 'quota' }, 500, origin);
    if (input.kind === 'forum' && tq.turns_today >= settings.talk_turns_daily_limit) {
      return json({ status: 'fallback', reason: 'daily_limit', limit: settings.talk_turns_daily_limit }, 200, origin);
    }
    if (Number(tq.spent_this_month) >= Number(settings.monthly_budget_usd)) {
      return json({ status: 'fallback', reason: 'budget' }, 200, origin);
    }
    const { data: recent } = await db.from('talk_messages')
      .select('sender, author_name, content').eq('question_id', input.question_id)
      .order('created_at', { ascending: false }).limit(HISTORY_MESSAGES);
    const thread = (recent ?? []).reverse().map((m) => `[${speakerOf(m)}]: ${m.content}`).join('\n');
    const id = input.personas[0];
    let reply: Reply;
    try { reply = await askLogged(db, anthropicKey, id, input, thread, userId); } catch (e) {
      console.error(String(e));
      return json({ status: 'fallback', reason: BILLING_ERROR.test(String(e)) ? 'budget' : 'ai_error' }, 200, origin);
    }
    const { data: saved, error: saveError } = await db.from('talk_messages').insert({
      question_id: input.question_id, sender: id, user_id: null, requested_by: userId,
      author_name: PERSONAS_CONFIG.personas[id].name, content: reply.text, model: reply.model,
      input_tokens: reply.input_tokens, output_tokens: reply.output_tokens, cost_usd: reply.cost_usd,
      auto: input.kind === 'forum_auto',
    }).select('id, question_id, sender, author_name, content, model, created_at').single();
    if (saveError || !saved) {
      console.error('save talk', saveError?.message);
      return json({ status: 'error', reason: 'save' }, 500, origin);
    }
    return json({
      status: 'ok', message: saved,
      run_turns: input.kind === 'forum_auto' ? caps.run_turns + 1 : null,
      run_limit: input.kind === 'forum_auto' ? settings.auto_turns_per_run : null,
      remaining: input.kind === 'forum' ? Math.max(0, settings.talk_turns_daily_limit - tq.turns_today - 1) : null,
    }, 200, origin);
  }

  if (!settings.ai_enabled || !anthropicKey) return json({ status: 'fallback', reason: 'ai_disabled' }, 200, origin);

  const { data: quota, error: quotaError } = await db.rpc('tango_quota', { p_user: userId }).single();
  if (quotaError || !quota) return json({ status: 'error', reason: 'quota' }, 500, origin);
  if (quota.sent_today + input.personas.length > settings.tango_daily_limit) {
    return json({ status: 'fallback', reason: 'daily_limit', limit: settings.tango_daily_limit }, 200, origin);
  }
  if (Number(quota.spent_this_month) >= Number(settings.monthly_budget_usd)) {
    return json({ status: 'fallback', reason: 'budget' }, 200, origin);
  }

  // 4. Conversation and recent history
  let conversationId = input.conversation_id;
  let transcript = '';
  if (conversationId) {
    const { data: conv } = await db.from('tango_conversations').select('id, user_id, kind').eq('id', conversationId).maybeSingle();
    if (!conv || conv.user_id !== userId || conv.kind !== input.kind) conversationId = null;
  }
  if (conversationId) {
    const { data: recent } = await db.from('tango_messages')
      .select('sender, content').eq('conversation_id', conversationId)
      .order('id', { ascending: false }).limit(HISTORY_MESSAGES);
    transcript = (recent ?? []).reverse()
      .filter((m) => input!.kind !== 'debate' || m.sender !== 'user') // in a debate the question is in the instructions
      .map((m) => `[${speakerName(m.sender)}]: ${m.content}`).join('\n');
  }

  // 5. Ask the experts: in parallel for a chat, one after another for a meeting
  const replies: Reply[] = [];
  const errors: unknown[] = [];
  const failed: PersonaId[] = [];
  if (input.kind === 'meeting') {
    let turn = transcript ? transcript + '\n' : '';
    turn += `[Visitor]: ${input.text}`;
    for (const id of input.personas) {
      try {
        const r = await askLogged(db, anthropicKey, id, input, turn, userId);
        replies.push(r);
        turn += `\n[${speakerName(id)}]: ${r.text}`;
      } catch (e) { errors.push(e); failed.push(id); }
    }
  } else {
    const results = await Promise.allSettled(input.personas.map((id) => askLogged(db, anthropicKey, id, input!, transcript, userId)));
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') replies.push(r.value);
      else { errors.push(r.reason); failed.push(input!.personas[i]); }
    });
  }
  errors.forEach((e) => console.error(String(e)));
  if (replies.length === 0) {
    const outOfCredit = errors.some((e) => BILLING_ERROR.test(String(e)));
    return json({ status: 'fallback', reason: outOfCredit ? 'budget' : 'ai_error' }, 200, origin);
  }

  // 6. Save
  const mode = storedMode(input);
  const isNew = !conversationId;
  if (isNew) {
    const title = input.kind === 'vision' ? `${input.year}: ${input.text}` : input.text;
    const { data: conv, error } = await db.from('tango_conversations')
      .insert({ user_id: userId, title: title.slice(0, 120), mode, lang: input.lang, kind: input.kind })
      .select('id').single();
    if (error || !conv) return json({ status: 'error', reason: 'save' }, 500, origin);
    conversationId = conv.id;
  } else {
    await db.from('tango_conversations').update({ updated_at: new Date().toISOString(), mode }).eq('id', conversationId);
  }
  // Every row lists every column: in a bulk insert, a missing column becomes NULL, not its default.
  const visitorRow = { conversation_id: conversationId, user_id: userId, sender: 'user', mode, content: input.text,
    model: null, input_tokens: null, output_tokens: null, cost_usd: 0 };
  const rows = [
    // In a debate the question is saved once, when the debate starts.
    ...(input.kind === 'debate' && !isNew ? [] : [visitorRow]),
    ...replies.map((r) => ({
      conversation_id: conversationId, user_id: userId, sender: r.persona, mode, content: r.text,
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
    remaining: Math.max(0, settings.tango_daily_limit - quota.sent_today - replies.length),
  }, 200, origin);
});
