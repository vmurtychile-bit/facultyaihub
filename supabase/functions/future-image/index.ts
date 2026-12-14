// AI pictures for a Time Machine vision.
//
// POST /functions/v1/future-image   (Authorization: Bearer <user access token>)
// body: { vision_id: number }
//
// Generates the three pictures of a vision (aerial, building, classroom) once, from the real UDD campus photo
// of that year and the vision's text, stores them in Storage (bucket "vision-images") and marks the vision
// "ready". Re-rendering on the page only switches between visions: it never calls this function again.
//
// Checks, in order: signed-in user, own vision not yet rendered, AI switched on, provider key present,
// renders per day (app_settings.images_daily_limit), monthly AI budget.
// Answers { status: "ok", images } | { status: "fallback", reason } | { status: "error", reason }.
//
// Provider: Mistral (Vik's account), its built-in image_generation tool through the Conversations API.
// Secret: MISTRAL_API_KEY. The campus photo is sent as the reference image; the tool draws a new picture
// guided by it and by the description in the prompt (it is not a pixel-level edit of the photo).

import { cors, json, serviceClient, currentUser } from '../_shared/http.ts';

const VIEWS = ['aerial', 'building', 'classroom'] as const;
type View = typeof VIEWS[number];
const BUCKET = 'vision-images';
const MISTRAL = 'https://api.mistral.ai/v1';
const MODEL = 'mistral-medium-latest';
// Mistral bills the image tool per image (about USD 0.10 each, Dec 2026); tokens add a fraction of a cent.
const COST_PER_IMAGE_USD = 0.1;
// The real campus photos used as references. 2027 has no photos of its own yet: it uses 2026.
const SITE = 'https://www.facultyaihub.com';
const PHOTO_YEAR: Record<string, string> = { '2027': '2026', '2026': '2026', '2030': '2030', '2035': '2035', '2040': '2040', '2050': '2050' };

const VIEW_TEXT: Record<View, string> = {
  aerial: 'an aerial photograph of the Universidad del Desarrollo campus at San Carlos de Apoquindo, Santiago, Chile, with the Andes foothills behind',
  building: 'a photograph of the main building of the Universidad del Desarrollo campus at San Carlos de Apoquindo, Santiago, Chile',
  classroom: 'a photograph of a classroom at the Universidad del Desarrollo, Santiago, Chile, during an entrepreneurship class',
};

function prompt(view: View, year: string, vision: string): string {
  return [
    `Create one realistic photograph: ${VIEW_TEXT[view]}, imagined in the year ${year}.`,
    'Keep it recognisable as this same campus: same architecture, landscape and light as the reference photo.',
    `Show the changes described in this vision of learning, written by a professor:\n"""${vision.slice(0, 900)}"""`,
    'Photographic style, natural colours, no text, no logos, no watermarks. People, if any, are fictional and not',
    'identifiable. Do not ask questions: generate the image now with the image generation tool.',
  ].join('\n');
}

let agentId: string | null = null; // created once per function instance

async function mistral(path: string, key: string, body?: unknown): Promise<Response> {
  return await fetch(MISTRAL + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: body ? 'application/json' : 'application/octet-stream' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function ensureAgent(key: string): Promise<string> {
  if (agentId) return agentId;
  const res = await mistral('/agents', key, {
    model: MODEL, name: 'facultyaihub future pictures',
    description: 'Draws the UDD campus as imagined in a vision of the future.',
    instructions: 'Always use the image generation tool to create exactly one image. Never answer with text only.',
    tools: [{ type: 'image_generation' }],
    completion_args: { temperature: 0.3, top_p: 0.95 },
  });
  if (!res.ok) throw new Error(`agent ${res.status} ${(await res.text()).slice(0, 200)}`);
  agentId = (await res.json()).id;
  return agentId!;
}

/** Asks Mistral for one picture and returns its bytes. Tries with the reference photo, then text only. */
async function generate(key: string, view: View, year: string, vision: string): Promise<Uint8Array> {
  const agent = await ensureAgent(key);
  const text = prompt(view, year, vision);
  const photo = `${SITE}/images/${view}-${PHOTO_YEAR[year] ?? '2026'}.jpg`;
  const attempts = [
    [{ role: 'user', content: [{ type: 'text', text }, { type: 'image_url', image_url: photo }] }],
    text,
  ];
  let last = '';
  for (const inputs of attempts) {
    const res = await mistral('/conversations', key, { agent_id: agent, inputs, stream: false, store: false });
    if (!res.ok) { last = `conversation ${res.status} ${(await res.text()).slice(0, 200)}`; continue; }
    const data = await res.json();
    const chunk = (data.outputs ?? []).flatMap((o: { content?: unknown }) => Array.isArray(o.content) ? o.content : [])
      .find((c: { type?: string; file_id?: string }) => c.type === 'tool_file' && c.file_id);
    if (!chunk) { last = 'no image in the answer'; continue; }
    const file = await mistral(`/files/${chunk.file_id}/content`, key);
    if (!file.ok) { last = `download ${file.status}`; continue; }
    return new Uint8Array(await file.arrayBuffer());
  }
  throw new Error(`${view}: ${last}`);
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) });
  if (req.method !== 'POST') return json({ status: 'error', reason: 'method' }, 405, origin);

  const db = serviceClient();
  const user = await currentUser(db, req);
  if (!user) return json({ status: 'error', reason: 'auth' }, 401, origin);

  let visionId = 0;
  try { visionId = Number((await req.json())?.vision_id); } catch { visionId = 0; }
  if (!Number.isInteger(visionId) || visionId <= 0) return json({ status: 'error', reason: 'input' }, 400, origin);

  const { data: vision } = await db.from('tm_visions')
    .select('id, user_id, year, content, hidden, image_status').eq('id', visionId).maybeSingle();
  if (!vision || vision.user_id !== user.id || vision.hidden) return json({ status: 'error', reason: 'not_found' }, 404, origin);
  if (vision.image_status === 'ready' || vision.image_status === 'pending') {
    return json({ status: 'error', reason: 'already_rendered' }, 409, origin);
  }

  const { data: settings } = await db.from('app_settings').select('*').single();
  if (!settings) return json({ status: 'error', reason: 'settings' }, 500, origin);
  if (!settings.ai_enabled) return json({ status: 'fallback', reason: 'ai_disabled' }, 200, origin);
  const key = Deno.env.get('MISTRAL_API_KEY');
  if (!key) return json({ status: 'fallback', reason: 'image_provider_missing' }, 200, origin);

  const { data: quota } = await db.rpc('image_quota', { p_user: user.id }).single();
  if (!quota) return json({ status: 'error', reason: 'quota' }, 500, origin);
  if (quota.renders_today >= settings.images_daily_limit) {
    return json({ status: 'fallback', reason: 'daily_limit', limit: settings.images_daily_limit }, 200, origin);
  }
  if (Number(quota.spent_this_month) + COST_PER_IMAGE_USD * VIEWS.length > Number(settings.monthly_budget_usd)) {
    return json({ status: 'fallback', reason: 'budget' }, 200, origin);
  }

  // Claim the vision first, so two clicks can't render it twice.
  const { data: claimed } = await db.from('tm_visions')
    .update({ image_status: 'pending', rendered_at: new Date().toISOString() })
    .eq('id', visionId).in('image_status', ['none', 'failed']).select('id');
  if (!claimed?.length) return json({ status: 'error', reason: 'already_rendered' }, 409, origin);

  const results = await Promise.allSettled(VIEWS.map(async (view) => {
    const bytes = await generate(key, view, vision.year, vision.content);
    const path = `${visionId}/${view}.png`;
    const { error } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/png', upsert: true });
    if (error) throw new Error(`${view}: storage ${error.message}`);
    return [view, path] as const;
  }));
  const made = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  results.forEach((r) => { if (r.status === 'rejected') console.error(String(r.reason)); });
  const cost = made.length * COST_PER_IMAGE_USD;

  if (made.length < VIEWS.length) {
    await db.from('tm_visions').update({ image_status: 'failed', image_cost_usd: cost }).eq('id', visionId);
    if (made.length) await db.storage.from(BUCKET).remove(made.map(([, p]) => p));
    return json({ status: 'fallback', reason: 'image_error' }, 200, origin);
  }
  const images = Object.fromEntries(made);
  await db.from('tm_visions').update({ image_status: 'ready', images, image_cost_usd: cost }).eq('id', visionId);
  return json({ status: 'ok', images }, 200, origin);
});
