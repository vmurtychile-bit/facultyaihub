// Shared Supabase client and small helpers used by every page.

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_JS_URL } from './config.js';

// Read before the client starts: it removes the tokens from the URL once it has used them.
// Invitation and password-reset links both end with the visitor choosing a password.
const linkType = new URLSearchParams(location.hash.slice(1)).get('type');
export const cameFromRecoveryLink = linkType === 'recovery' || linkType === 'invite';

const { createClient } = await import(SUPABASE_JS_URL);

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** Current session or null. */
export async function getSession() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

/** Profile of the signed-in user ({ id, display_name, role }) or null. */
export async function getMyProfile() {
  const session = await getSession();
  if (!session) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, display_name, role')
    .eq('id', session.user.id)
    .single();
  if (error) return null;
  return data;
}

export const isAdminRole = (role) => role === 'admin' || role === 'superadmin';
