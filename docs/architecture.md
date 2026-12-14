# Architecture

facultyaihub.com is a static website with a small backend on Supabase. The goal is to keep it cheap, simple to maintain, and safe for many professors and, later, students.

## How the pieces connect

```
                         ┌──────────────────────────────┐
  Visitor's browser ───► │ Vercel: static pages (site/) │   no secrets, no build step
         │               └──────────────────────────────┘
         │
         ├──► Supabase Auth ............ sign-up, log-in, email confirmation
         ├──► Supabase Postgres ........ profiles, roles, usage, image records (Row Level Security)
         ├──► Supabase Storage ......... generated "future" images
         └──► Supabase Edge Functions .. the only place that holds secret keys
                 ├── tango ............. synthetic experts (Tango, Time Machine, Talk) ──► Anthropic API (Claude)
                 └── future-image ...... image creator ──► image generation API
```

## Key decisions

| Decision | Why |
|---|---|
| Keep the static site + `build_site.py` | Vik designs pages in Claude Design (`webpages/*.dc.html`). The build turns them into `site/`. No framework migration, nothing to break. |
| Secrets live in Supabase Edge Functions, not in Vercel | On Vercel's free plan, collaborators can't manage environment variables. Supabase is managed by the project superadmins, so the team controls its own keys. |
| Browser only gets public keys | The Supabase URL and the anon (publishable) key are designed to be public. Row Level Security in the database decides what each user can read or change. |
| AI calls go through Edge Functions | The browser never talks to Anthropic or the image provider directly, so keys can't leak and every call is checked against the user's role and limits. |
| Images stored in Supabase Storage, not git | Committing images would redeploy the site on every image, bloat the repo, and put user content in the code. |
| Database changes as SQL migrations in `supabase/migrations/` | Every change to tables, roles or policies is versioned in git, reviewed in a PR and reproducible. |

## Roles

| Role | Who | Can |
|---|---|---|
| `superadmin` | The two project owners | Everything an admin can, plus promote or demote admins and change global settings (AI on/off, daily limits, monthly budget). |
| `admin` | People chosen by the superadmins | Moderate images and forum posts, see usage. |
| `user` | Anyone who signs up (default) | Use Tango with AI, create images, within daily limits. |

Visitors without an account can browse every page and use Tango in scripted mode (no AI, no cost).
A user can never change their own role: only a superadmin can, and the database enforces it.

## AI cost controls

- Models for Tango: a different low-cost Claude model per expert (Haiku 5.5, Sonnet 5.5, Opus 5.5; see `personas/README.md`). Short replies (2 to 4 sentences), only the last 12 messages are sent.
- Only the experts switched on are asked, in parallel.
- Daily limit per user for Tango messages and for images.
- Monthly budget cap: when reached, Tango falls back to scripted replies and the image creator pauses. The site keeps working.
- Every reply is saved in `tango_messages` with model, tokens and cost; users see their own history, superadmins see all.

## Where things live

| Folder | Contents |
|---|---|
| `webpages/` | Page sources in Claude Design format and their images. Edit pages here. |
| `src/` | Hand-written app code: account and admin pages, shared JavaScript (Supabase client, account button) and CSS. Copied into `site/` by the build. |
| `site/` | Generated website served by Vercel. Don't edit by hand: run `python3 build_site.py`. |
| `personas/` | Profiles of the synthetic experts and the Time Machine persona. |
| `supabase/migrations/` | Database schema, roles and security policies (SQL). |
| `supabase/functions/` | Edge Functions (TypeScript, Deno): Tango and the image creator. |
| `supabase/tests/` | SQL tests for the database rules. |
| `supabase/auth-config.json` | Sign-in settings of the hosted project (applied with `scripts/apply-auth-config.mjs`). |
| `tests/` | End-to-end checks through the public API. |
| `scripts/` | Maintenance scripts. |
| `docs/` | Architecture, roadmap, operations and decisions. |
