# Operations

Day-to-day tasks for the Supabase backend. All commands run from the repo root.

Project: `facultyaihub` · ref `rvihvppcohqilaabrjhh` · region São Paulo · organization "cbecar proyectos" (Pro plan).

## Credentials you need

| What | Where it comes from | Where it lives |
|---|---|---|
| Access token (`sbp_…`) | supabase.com/dashboard/account/tokens, scoped to this project | Your password manager. Export as `SUPABASE_ACCESS_TOKEN` when running commands. Expires: create a new one when needed. |
| Database password | Set when the project was created | Your password manager. Export as `SUPABASE_DB_PASSWORD`. |
| Secret key (`sb_secret_…`) | Project Settings > API Keys | Only for server code and tests. Never in the browser or in git. |
| Publishable key (`sb_publishable_…`) | Project Settings > API Keys | Public by design: `src/js/config.js`. |

## Database changes

Every change is a new file in `supabase/migrations/` (never edit one that's already applied).

```
npx supabase migration new short_description      # creates the file
npx supabase db push --remote --dry-run            # shows what would change
npx supabase db push --remote                      # applies it
```

## Tests

```
# Database rules (runs in a transaction that is undone: leaves nothing behind)
npx supabase db query --remote -f supabase/tests/roles_test.sql

# Accounts and roles through the public API, like a browser
SUPABASE_SECRET_KEY=sb_secret_... node tests/auth-flow.test.mjs

# Talk forum, expert turns, continuous mode and vision pictures (two clients, three roles)
SUPABASE_SECRET_KEY=sb_secret_... node tests/forum-images.test.mjs

# Supabase's own security review
npx supabase db advisors --remote
```

Expected advisor warning: `admin_list_users()` is callable by signed-in users. That's intended: it checks
the caller's role itself and returns emails only to admins.

## Intro video (Intro page)

The video lives in `webpages/media/`: `intro.mp4` and its poster `intro-poster.jpg` (a frame of the video).
To replace it, overwrite both files keeping the same names (the poster is optional but should match the new video),
run `python3 build_site.py`, commit `webpages/media/` and `site/media/`, and open a Pull Request. No code changes needed.

## Tango AI (Edge Function)

- Code: `supabase/functions/tango/index.ts`. Expert models and instructions: `personas/personas.json`.
- After editing either, rebuild (`python3 build_site.py` regenerates `supabase/functions/_shared/personas.ts`) and deploy:

```
npx supabase functions deploy tango --remote=rvihvppcohqilaabrjhh --use-api --no-verify-jwt
```

- Secret `ANTHROPIC_API_KEY` lives in Supabase (Project > Edge Functions > Secrets). To replace it, write
  `ANTHROPIC_API_KEY=...` to a temporary file, run
  `npx supabase secrets set --env-file <file> --remote=rvihvppcohqilaabrjhh`, then delete the file.
- The function also serves the Faculty Meeting (`kind: meeting`), Time Machine vision comments (`vision`),
  Talk forum expert turns (`forum`, limit `talk_turns_daily_limit` per user per day) and the admin continuous
  mode (`forum_auto`: the server checks the caller is admin or superadmin, otherwise 403).
- The AI only answers when "AI enabled" is on in `/admin`. The daily limit counts the user's AI replies since
  midnight (Chile time); the monthly budget sums the cost of every reply this month. When either is reached,
  Tango uses scripted replies.
- Test (costs under one US cent): `SUPABASE_SECRET_KEY=sb_secret_... node tests/tango-flow.test.mjs`.
- Logs: Supabase dashboard > Edge Functions > tango > Logs.
- **The Anthropic key has an expiry date** (set in the Claude Console). When it expires, or when the API credit runs out,
  Tango falls back to scripted replies. To renew: Vik creates a new key in the workspace "facultyaihub", sends it through a
  one-time link, and it's stored with the `secrets set` command above. Credit is shared with Vik's other API use:
  keep the monthly budget in `/admin` below what's left (USD 20 to start).

## Session on the pages (fixed 15 Dec 2026)

Tango, Talk and Time Machine learn about the session from `src/js/tango-bridge.js`, the account button from
`src/js/account-widget.js`. Rules that keep them in agreement:
- The session comes with `supabase.auth.onAuthStateChange((event, session) => ...)`. Never call Supabase (or `await`
  anything from it) inside that callback: it can lock up. Use `setTimeout(..., 0)` if you must.
- Every session check has a time limit (`checkSession`/`getSession` in `src/js/supabase.js`, 8 s).
- The client uses a per-page lock instead of the browser-wide one (Safari kept the shared lock and pages waited forever).
- supabase-js is a local file, `src/js/vendor/supabase-js-2.120.0.umd.js`, loaded before the modules. To update it,
  download the new `dist/umd/supabase.js`, change the file name and the version in `build_site.py`, `src/*.html` and
  `SUPABASE_JS_URL` (backup) in `src/js/config.js`.

## AI caps and the usage log

Every AI call by the Edge Functions is a row in `ai_usage` (function, kind, user, model, tokens, images, cost, ok).
Admin > "AI use today" sums it since midnight, Chile time. Caps, all in Admin and all checked on the server:

| Setting | Default | What it limits |
|---|---|---|
| `tango_daily_limit` | 60 | AI replies per user per day (Tango, Faculty Meeting, Time Machine comments) |
| `talk_turns_daily_limit` | 20 | Talk expert turns per user per day |
| `images_daily_limit` | 3 (Vik set 10) | Time Machine renders per user per day (3 images each) |
| `ai_calls_daily_limit` | 300 | AI calls per day for the whole site, every feature |
| `auto_turns_per_run` | 12 | Turns in one continuous-mode run: the server stops the run there |
| `auto_turns_daily_limit` | 36 | Continuous-mode turns per day for the whole site |
| `monthly_budget_usd` | 20 | Everything above, in dollars per month (superadmins only) |

## Time Machine pictures (Edge Function `future-image`)

- Code: `supabase/functions/future-image/index.ts`. Deploy:
  `npx supabase functions deploy future-image --remote=rvihvppcohqilaabrjhh --use-api --no-verify-jwt`
- Provider: Mistral, built-in `image_generation` tool (Agents and Conversations API), model `mistral-medium-latest`.
  It needs a Mistral API key (console.mistral.ai > API keys, with API credit; a Le Chat subscription is not
  enough). A superadmin pastes it in Admin > "Time Machine pictures: image API key": the Edge Function `admin-ai`
  checks it with Mistral (free call) and stores it in Supabase Vault (secret `image_api_key`). It is never sent back
  to the browser. "Test image generation" draws one picture (about USD 0.10). The `MISTRAL_API_KEY` function secret
  still works as a backup.
- Without the key the function answers `fallback / image_provider_missing`: the vision is saved and shown without pictures.
- Each vision gets three pictures once (about USD 0.10 each, so about USD 0.30 per vision), stored in the public bucket
  `vision-images`. "Re-render" on the page only switches between visions that already have pictures.
- Limits: `images_daily_limit` renders per user per day (default 3), and the monthly AI budget, which adds up Tango,
  Talk and picture costs (`private.ai_spend_this_month()`).
- Admins delete a vision and its pictures from `/admin` > Visions.

## Talk forum

- Table `talk_messages`: anyone can read; signed-in users write their own comments and delete them; admins delete any.
  Expert messages are written only by the `tango` function.
- Continuous mode: `/admin` > Continuous mode. The experts take turns in one thread (dean, researcher, practitioner),
  up to 30 turns, until an admin stops it. Each turn costs like one Tango reply.

## Sign-in settings

Stored in `supabase/auth-config.json` (site URL, allowed redirect URLs, password rules, email confirmation).
After changing the file:

```
SUPABASE_ACCESS_TOKEN=sbp_... node scripts/apply-auth-config.mjs
```

## Assigning roles

- New accounts always start as `user`.
- Superadmins change roles from the admin page (`/admin`).
- The first superadmins are assigned once from the SQL editor (Supabase dashboard > SQL Editor) or the CLI:

```sql
update public.profiles
set role = 'superadmin'
where id = (select id from auth.users where email = 'person@example.com');
```

The database never allows removing the last superadmin.

## Known limits

- **Email:** until a custom SMTP server is configured, Supabase only sends confirmation and password-reset
  emails to members of the Supabase organization, at most 2 per hour. Public sign-up needs custom SMTP first
  (see `docs/roadmap.md`).
- **Sign-up is open without email confirmation** (`mailer_autoconfirm: true`, since 15 Dec 2026): new accounts work
  at once. Password-reset emails still reach only the Supabase team until a custom SMTP server is configured (e.g.
  Resend's free plan). Until then, a superadmin can send a reset from the Supabase dashboard (Authentication > Users)
  only to team members; for others, delete the account and let them sign up again. To close sign-up: set
  `disable_signup: true` and `SIGNUP_OPEN = false`, apply the config and rebuild.
