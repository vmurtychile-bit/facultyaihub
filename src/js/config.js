// Public settings for the browser. These values are designed to be public:
// the publishable key only allows what the database's Row Level Security permits.
// Never put a secret key here.

export const SUPABASE_URL = 'https://rvihvppcohqilaabrjhh.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_uoCvPLNrKB6_Sh1fzYyHiw_Hx-urqRg';

// Public sign-up is open (15 Dec 2026). Without a custom email server (SMTP) Supabase only emails the project team,
// so new accounts are confirmed at once (mailer_autoconfirm in supabase/auth-config.json). Keep in sync with
// "disable_signup" there.
export const SIGNUP_OPEN = true;

// Pinned so a library update can never change the site without a reviewed change.
export const SUPABASE_JS_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
