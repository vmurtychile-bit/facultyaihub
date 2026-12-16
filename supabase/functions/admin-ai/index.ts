// Admin tools for the AI providers. Superadmins only (checked here with the caller's profile).
//
// POST /functions/v1/admin-ai   (Authorization: Bearer <user access token>)
//   { action: "key_status" }            -> { status: "ok", is_set, updated_at }       (admins too)
//   { action: "set_key", key: "..." }   -> checks the key with Mistral (free call), stores it in Vault
//   { action: "test_image" }            -> generates one test picture (about USD 0.10), returns it as a data URL
//
// The key is never returned to the browser: Admin only learns whether it is set.

import { cors, json, serviceClient, currentUser, isAdminRole } from '../_shared/http.ts';
import { imageKey, checkKey, generateImage, logImages, COST_PER_IMAGE_USD } from '../_shared/images.ts';

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) });
  if (req.method !== 'POST') return json({ status: 'error', reason: 'method' }, 405, origin);

  const db = serviceClient();
  const user = await currentUser(db, req);
  if (!user) return json({ status: 'error', reason: 'auth' }, 401, origin);
  if (!isAdminRole(user.role)) return json({ status: 'error', reason: 'forbidden' }, 403, origin);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { body = {}; }
  const action = body.action;

  if (action === 'key_status') {
    const { data } = await db.rpc('image_key_status').maybeSingle();
    const fromSecret = Boolean(Deno.env.get('MISTRAL_API_KEY'));
    return json({ status: 'ok', is_set: Boolean(data?.is_set) || fromSecret, updated_at: data?.updated_at ?? null,
      source: data?.is_set ? 'vault' : fromSecret ? 'secret' : null }, 200, origin);
  }

  if (user.role !== 'superadmin') return json({ status: 'error', reason: 'forbidden' }, 403, origin);

  if (action === 'set_key') {
    const key = typeof body.key === 'string' ? body.key.trim() : '';
    if (key.length < 20 || key.length > 200 || /\s/.test(key)) return json({ status: 'error', reason: 'invalid_key' }, 400, origin);
    const problem = await checkKey(key);
    if (problem) return json({ status: 'error', reason: problem }, 400, origin);
    const { error } = await db.rpc('set_image_key', { p_key: key });
    if (error) { console.error('set key', error.message); return json({ status: 'error', reason: 'save' }, 500, origin); }
    return json({ status: 'ok' }, 200, origin);
  }

  if (action === 'test_image') {
    const key = await imageKey(db);
    if (!key) return json({ status: 'fallback', reason: 'image_provider_missing' }, 200, origin);
    const { data: settings } = await db.from('app_settings').select('*').single();
    const { data: caps } = await db.rpc('ai_caps', { p_run: null }).single();
    if (!settings || !caps) return json({ status: 'error', reason: 'settings' }, 500, origin);
    if (caps.site_today + 1 > settings.ai_calls_daily_limit) return json({ status: 'fallback', reason: 'global_limit' }, 200, origin);
    const started = Date.now();
    try {
      const bytes = await generateImage(key, 'building', '2030', 'A calm campus morning; students working in small groups with laptops on the lawn.');
      await logImages(db, { kind: 'image_test', fn: 'admin-ai', user_id: user.id, images: 1, ok: true });
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return json({ status: 'ok', image: `data:image/png;base64,${btoa(bin)}`, seconds: Math.round((Date.now() - started) / 1000),
        cost_usd: COST_PER_IMAGE_USD }, 200, origin);
    } catch (e) {
      console.error('test image', String(e));
      await logImages(db, { kind: 'image_test', fn: 'admin-ai', user_id: user.id, images: 0, ok: false });
      return json({ status: 'error', reason: 'image_error', detail: String(e).slice(0, 200) }, 200, origin);
    }
  }

  return json({ status: 'error', reason: 'input' }, 400, origin);
});
