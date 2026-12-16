// Image generation with Mistral (Vik's account): the built-in image_generation tool of the Agents and
// Conversations APIs. Used by future-image (Time Machine pictures) and admin-ai (key test).
//
// The API key is stored in Supabase Vault (secret "image_api_key", pasted by a superadmin in /admin) or, as a
// backup, in the Edge Function secret MISTRAL_API_KEY. It never leaves the server.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

export const VIEWS = ['aerial', 'building', 'classroom'] as const;
export type View = typeof VIEWS[number];
const MISTRAL = 'https://api.mistral.ai/v1';
const MODEL = 'mistral-medium-latest';
// Mistral bills the image tool per image (about USD 0.10 each, Dec 2026); tokens add a fraction of a cent.
export const COST_PER_IMAGE_USD = 0.1;
// The real campus photos used as references. 2027 has no photos of its own yet: it uses 2026.
const SITE = 'https://facultyaihub.com';
const PHOTO_YEAR: Record<string, string> = { '2027': '2026', '2026': '2026', '2030': '2030', '2035': '2035', '2040': '2040', '2050': '2050' };

const VIEW_TEXT: Record<View, string> = {
  aerial: 'an aerial photograph of the Universidad del Desarrollo campus at San Carlos de Apoquindo, Santiago, Chile, with the Andes foothills behind',
  building: 'a photograph of the main building of the Universidad del Desarrollo campus at San Carlos de Apoquindo, Santiago, Chile',
  classroom: 'a photograph of a classroom at the Universidad del Desarrollo, Santiago, Chile, during an entrepreneurship class',
};

/** The key from Vault, else from the MISTRAL_API_KEY secret, else null. */
export async function imageKey(db: SupabaseClient): Promise<string | null> {
  const { data, error } = await db.rpc('get_image_key');
  if (!error && typeof data === 'string' && data.length > 0) return data;
  return Deno.env.get('MISTRAL_API_KEY') || null;
}

function prompt(view: View, year: string, vision: string): string {
  return [
    `Create one realistic photograph: ${VIEW_TEXT[view]}, imagined in the year ${year}.`,
    'Keep it recognisable as this same campus: same architecture, landscape and light as the reference photo.',
    `Show the changes described in this vision of learning, written by a professor:\n"""${vision.slice(0, 900)}"""`,
    'Photographic style, natural colours, no text, no logos, no watermarks. People, if any, are fictional and not',
    'identifiable. Do not ask questions: generate the image now with the image generation tool.',
  ].join('\n');
}

const agents = new Map<string, string>(); // one agent per key, per function instance

async function mistral(path: string, key: string, body?: unknown): Promise<Response> {
  return await fetch(MISTRAL + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: body ? 'application/json' : 'application/octet-stream' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(90_000),
  });
}

/** Checks the key without generating anything (free). Resolves to '' when valid, or the reason. */
export async function checkKey(key: string): Promise<string> {
  const res = await fetch(`${MISTRAL}/models`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!res) return 'network';
  if (res.status === 401 || res.status === 403) return 'invalid_key';
  return res.ok ? '' : `http_${res.status}`;
}

async function ensureAgent(key: string): Promise<string> {
  const known = agents.get(key);
  if (known) return known;
  const res = await mistral('/agents', key, {
    model: MODEL, name: 'facultyaihub future pictures',
    description: 'Draws the UDD campus as imagined in a vision of the future.',
    instructions: 'Always use the image generation tool to create exactly one image. Never answer with text only.',
    tools: [{ type: 'image_generation' }],
    completion_args: { temperature: 0.3, top_p: 0.95 },
  });
  if (!res.ok) throw new Error(`agent ${res.status} ${(await res.text()).slice(0, 200)}`);
  const id = (await res.json()).id as string;
  agents.set(key, id);
  return id;
}

/** Asks Mistral for one picture and returns its bytes. Tries with the reference photo, then text only. */
export async function generateImage(key: string, view: View, year: string, vision: string): Promise<Uint8Array> {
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

/** Logs image calls in ai_usage. */
export async function logImages(db: SupabaseClient, row: { kind: 'image' | 'image_test'; fn: string; user_id: string; images: number; ok: boolean }) {
  const { error } = await db.from('ai_usage').insert({ ...row, model: MODEL, input_tokens: 0, output_tokens: 0,
    cost_usd: row.images * COST_PER_IMAGE_USD, run_id: null });
  if (error) console.error('log usage', error.message);
}
