// Shared by the Edge Functions: CORS for the site's own origins, JSON answers and the signed-in user.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

const ALLOWED_ORIGIN = /^(https:\/\/(www\.)?facultyaihub\.com|https:\/\/facultyaihub(-[a-z0-9-]+)?\.vercel\.app|http:\/\/localhost:\d+|http:\/\/127\.0\.0\.1:\d+)$/;

export function cors(origin: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGIN.test(origin) ? origin : 'https://www.facultyaihub.com';
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

export function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } });
}

/** Server client with the service role (bypasses Row Level Security: check permissions in code). */
export function serviceClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL')!;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')!;
  return createClient(url, key, { auth: { persistSession: false } });
}

/** The signed-in user behind the request, with their role, or null. */
export async function currentUser(db: SupabaseClient, req: Request): Promise<{ id: string; role: string } | null> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) return null;
  const { data: profile } = await db.from('profiles').select('role').eq('id', data.user.id).maybeSingle();
  return { id: data.user.id, role: profile?.role ?? 'user' };
}

export const isAdminRole = (role: string) => role === 'admin' || role === 'superadmin';
