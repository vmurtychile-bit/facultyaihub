// Applies supabase/auth-config.json to the hosted Supabase project.
//
// Usage (Node 18+):
//   SUPABASE_ACCESS_TOKEN=sbp_... node scripts/apply-auth-config.mjs
//
// The access token is a personal token from supabase.com/dashboard/account/tokens.
// It is read from the environment only and never written to disk.

import { readFile } from 'node:fs/promises';

const PROJECT_REF = 'rvihvppcohqilaabrjhh';
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) {
  console.error('Set SUPABASE_ACCESS_TOKEN first.');
  process.exit(1);
}

const file = new URL('../supabase/auth-config.json', import.meta.url);
const config = JSON.parse(await readFile(file, 'utf8'));
// Keys starting with "_" are notes for people, not settings.
for (const key of Object.keys(config)) if (key.startsWith('_')) delete config[key];

const url = `https://api.supabase.com/v1/projects/${PROJECT_REF}/config/auth`;
const res = await fetch(url, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(config),
});

if (!res.ok) {
  console.error(`Supabase answered ${res.status}: ${await res.text()}`);
  process.exit(1);
}

const applied = await res.json();
for (const key of Object.keys(config)) {
  const ok = String(applied[key]) === String(config[key]);
  console.log(`${ok ? 'ok ' : 'DIFF'} ${key} = ${applied[key]}`);
}
