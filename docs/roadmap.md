# Roadmap

Work is built on the `develop` branch and published to `main` in releases.

- `v0.2.0`: foundation, accounts and roles (sections 0-2)
- `v0.3.0`: Tango experts with AI and conversation history (section 3)
- `v0.4.0`: Vik's adjustments of 13 Dec: menu, Time Machine with intro video, Faculty Meeting, Talk debates, What to Read Now
- `v0.5.0`: Time Machine image creator (section 4)
- Later releases: content and design, page by page (section 5)

## 0. Foundation
- [x] Tag the original mock as `v0.1.0` so it can be restored at any time
- [x] Branch flow: feature branches → `develop` → `main` (see `CONTRIBUTING.md`)
- [x] Repo structure, docs, changelog, PR template, `supabase/` folder
- [x] Persona names: Marisol Echeverría-Hale, Tomás Alvarenga, Valentina Moreau

## 1. Accounts and access
- [x] Supabase project `facultyaihub` (São Paulo), organization "cbecar proyectos" on the Pro plan (daily backups, never pauses)
- [x] Repo linked to the Supabase project (CLI); see `docs/operations.md`
- [x] Anthropic API key from the Claude Console (Max plan credits), stored as a Supabase secret
- [ ] Image generation provider chosen and its API key (Claude can't generate images; candidates: Mistral, FLUX)
- [ ] Email sending for sign-up confirmation (custom SMTP, e.g. Resend free plan): **required before public sign-up** (sign-up is closed until then)
- [ ] CAPTCHA for sign-up (Cloudflare Turnstile, free)
- [x] GitHub: ruleset "protect-main" (pull request required, no force push, no deletion). Admin role for collaborators doesn't exist on personal repos; backups come from Supabase Pro
- [x] Vercel: Vercel Authentication off for the project, so collaborators can open preview deployments

## 2. Users and roles
- [x] Migration: `profiles` table with role `superadmin` / `admin` / `user` (default `user`)
- [x] Row Level Security: users see their own profile, can't change their role; only superadmins change roles
- [x] Global settings table: AI on/off, daily limits, monthly budget
- [x] Tests: database rules (`supabase/tests/roles_test.sql`) and public API (`tests/auth-flow.test.mjs`)
- [x] Account page: sign in, create account, reset and change password, edit name
- [x] Account button on every page
- [x] Admin page: list users, change roles (superadmin only), global settings
- [x] Assign the two superadmins (created confirmed, initial passwords set by the owners)
- [x] AI cost per conversation and per month in the history page (superadmins)

## 3. Tango experts with AI
- [x] `personas/personas.json`: model, price and instructions of each expert (a different low-cost Claude model each)
- [x] Edge Function `tango`: checks login, AI switch, daily limit and budget; calls Claude; saves messages with cost
- [x] Tango page: real AI for signed-in users, scripted replies otherwise; on/off switch per expert; 2-3 s thinking time
- [x] Conversation history: users see their own, superadmins see all (`/history`)
- [ ] Turn the AI on from `/admin` after testing on the preview
- [ ] Persona photos on the cards (optimized, lightweight versions)

## 4. Time Machine image creator
- [ ] Storage bucket for images and `future_images` table (prompt, year, status)
- [ ] Edge Function `future-image`: checks login and limits, generates, stores
- [ ] Moderation: images are public only after an admin approves them
- [ ] Gallery of approved images on the home page

## 5. Content and design (page by page, following Vik's mockup)
- [x] Vik's adjustments of 13 Dec 2026: menu, Time Machine, Tango, Talk, Tool Kit (see `CHANGELOG.md`)
- [x] Time Machine: Vik's introduction video (provisional)
- [ ] Replace it with the video recorded at Vik's office (same file name, see `docs/operations.md`)
- [ ] Texts and pictures of its own for 2027 (today it reuses the 2026 starting point)
- [ ] Time Machine: fill in `[PERSONA NAME]` and backstory placeholders
- [ ] Replace classroom photos with fictional people
- [ ] Design pass: Time Machine, Tango, Teaching Studio, Tool Kit, Talk, account and admin pages
- [ ] Move the account button into each page's header

## 6. Before each release
- [ ] Privacy notice and terms of use (Chile's data protection law, Ley 21.719)
- [ ] Test the whole flow on the `develop` preview
- [x] Release `v0.2.0` (accounts and roles)
- [x] Release `v0.3.0` (Tango with AI, history)
- [x] Release `v0.4.0` (Vik's adjustments of 13 Dec, intro video)
