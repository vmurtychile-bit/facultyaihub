// Public settings for the browser. These values are designed to be public:
// the publishable key only allows what the database's Row Level Security permits.
// Never put a secret key here.

export const SUPABASE_URL = 'https://rvihvppcohqilaabrjhh.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_uoCvPLNrKB6_Sh1fzYyHiw_Hx-urqRg';

// Public sign-up stays closed until a custom email server (SMTP) is configured: without it Supabase
// only sends confirmation emails to the project team. Keep in sync with "disable_signup" in
// supabase/auth-config.json.
export const SIGNUP_OPEN = false;

// Pinned so a library update can never change the site without a reviewed change.
export const SUPABASE_JS_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
