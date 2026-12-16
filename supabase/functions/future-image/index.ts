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
// Key: Vault secret "image_api_key" (pasted in /admin by a superadmin), or the MISTRAL_API_KEY secret. Every
// image is logged in ai_usage and counts toward app_settings.ai_calls_daily_limit. The campus photo is sent as the reference image; the tool draws a new picture
// guided by it and by the description in the prompt (it is not a pixel-level edit of the photo).

import { cors, json, serviceClient, currentUser } from '../_shared/http.ts';
import { VIEWS, COST_PER_IMAGE_USD, imageKey, generateImage, logImages } from '../_shared/images.ts';

const BUCKET = 'vision-images';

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
  const key = await imageKey(db);
  if (!key) return json({ status: 'fallback', reason: 'image_provider_missing' }, 200, origin);
  const { data: caps } = await db.rpc('ai_caps', { p_run: null }).single();
  if (!caps) return json({ status: 'error', reason: 'quota' }, 500, origin);
  if (caps.site_today + VIEWS.length > settings.ai_calls_daily_limit) {
    return json({ status: 'fallback', reason: 'global_limit', limit: settings.ai_calls_daily_limit }, 200, origin);
  }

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
    const bytes = await generateImage(key, view, vision.year, vision.content);
    const path = `${visionId}/${view}.png`;
    const { error } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/png', upsert: true });
    if (error) throw new Error(`${view}: storage ${error.message}`);
    return [view, path] as const;
  }));
  const made = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  results.forEach((r) => { if (r.status === 'rejected') console.error(String(r.reason)); });
  const cost = made.length * COST_PER_IMAGE_USD;
  await logImages(db, { kind: 'image', fn: 'future-image', user_id: user.id, images: made.length, ok: made.length === VIEWS.length });

  if (made.length < VIEWS.length) {
    await db.from('tm_visions').update({ image_status: 'failed', image_cost_usd: cost }).eq('id', visionId);
    if (made.length) await db.storage.from(BUCKET).remove(made.map(([, p]) => p));
    return json({ status: 'fallback', reason: 'image_error' }, 200, origin);
  }
  const images = Object.fromEntries(made);
  await db.from('tm_visions').update({ image_status: 'ready', images, image_cost_usd: cost }).eq('id', visionId);
  return json({ status: 'ok', images }, 200, origin);
});
