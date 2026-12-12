# Roadmap

Everything is built on the `develop` branch and published together to `main` as release `v0.2.0`.

## 0. Foundation
- [x] Tag the original mock as `v0.1.0` so it can be restored at any time
- [x] Branch flow: feature branches → `develop` → `main` (see `CONTRIBUTING.md`)
- [x] Repo structure, docs, changelog, PR template, `supabase/` folder
- [x] Persona names: Marisol Echeverría-Hale, Tomás Alvarenga, Valentina Moreau

## 1. Accounts and access
- [ ] Supabase account and project `facultyaihub` (region São Paulo), created by the project owner
- [ ] Link the repo to the Supabase project (CLI)
- [ ] Anthropic API key from the Claude Console (Max plan credits), with a monthly spend limit
- [ ] Image generation provider chosen and its API key
- [ ] Email sending for sign-up confirmation (custom SMTP, e.g. Resend free plan)
- [ ] CAPTCHA for sign-up (Cloudflare Turnstile, free)
- [ ] GitHub: Admin role for the collaborator (repo secrets, branch protection)
- [ ] Vercel: allow collaborators to open preview deployments (Deployment Protection)

## 2. Users and roles
- [ ] Migration: `profiles` table with role `superadmin` / `admin` / `user` (default `user`)
- [ ] Row Level Security: users see their own profile, can't change their role
- [ ] Global settings table: AI on/off, daily limits, monthly budget
- [ ] Log-in / sign-up / log-out UI on every page
- [ ] Assign the two superadmins
- [ ] Simple admin page: list users, change roles (superadmin only), see usage

## 3. Tango experts with AI
- [ ] `personas/personas.json`: single source for bios, stances, prompts and scripted replies
- [ ] Edge Function `tango`: checks login and limits, calls Claude Haiku, logs usage
- [ ] Tango page: real AI for logged-in users, scripted replies otherwise
- [ ] Persona photos on the cards (optimized, lightweight versions)

## 4. Time Machine image creator
- [ ] Storage bucket for images and `future_images` table (prompt, year, status)
- [ ] Edge Function `future-image`: checks login and limits, generates, stores
- [ ] Moderation: images are public only after an admin approves them
- [ ] Gallery of approved images on the home page

## 5. Content and design (page by page, following Vik's mockup)
- [ ] Time Machine: fill in `[PERSONA NAME]` and backstory placeholders
- [ ] Replace classroom photos with fictional people
- [ ] Design pass: Time Machine, Tango, Teaching Studio, Tool Kit, Talk

## 6. Before publishing v0.2.0
- [ ] Privacy notice and terms of use (Chile's data protection law, Ley 21.719)
- [ ] Weekly database backup (free plan has no downloadable backups)
- [ ] Keep-alive so the free Supabase project doesn't pause after 7 idle days
- [ ] Test the whole flow on the `develop` preview
- [ ] Release PR `develop` → `main`, tag `v0.2.0`
