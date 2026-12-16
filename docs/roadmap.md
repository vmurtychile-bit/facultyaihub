# Roadmap

Work is built on the `develop` branch and published to `main` in releases.

- `v0.2.0`: foundation, accounts and roles (sections 0-2)
- `v0.3.0`: Tango experts with AI and conversation history (section 3)
- `v0.4.0`: Vik's adjustments of 13 Dec: menu, Time Machine with intro video, Faculty Meeting, Talk debates, What to Read Now
- `v0.5.0`: Vik's round 1 of 14 Dec: Intro page, Time Machine AI pictures, Talk forum, Tango chat, Toolkit images (section 4)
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
- [x] Image generation provider chosen: Mistral (Vik's account, image tool of the Conversations API)
- [ ] `MISTRAL_API_KEY` stored as a Supabase secret (until then, visions are saved without pictures)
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
- [x] Persona photos on the cards and in the chat bubbles

## 4. Time Machine image creator
- [x] Storage bucket `vision-images`; pictures are columns of `tm_visions` (status, paths, cost)
- [x] Edge Function `future-image`: checks login, AI switch, daily renders and budget; generates, stores
- [x] Moderation: admins delete visions and their pictures from `/admin` (pictures are public when made)
- [x] Latest visions with their pictures on the Time Machine
- [ ] First real render once `MISTRAL_API_KEY` is set; check quality and cost per image

## 5. Content and design (page by page, following Vik's mockup)
- [x] Vik's adjustments of 13 Dec 2026: menu, Time Machine, Tango, Talk, Tool Kit (see `CHANGELOG.md`)
- [x] Vik's introduction video (provisional), now on the Intro page
- [x] Vik's round 1 of 14 Dec 2026: Intro page, menu, theme memory, Time Machine, Talk forum, Tango chat, Toolkit images
- [x] Replace it with Vik's new recording (3:40, 14 Dec 2026)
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
- [x] Release `v0.5.0` (Vik's round 1 of 14 Dec, new welcome video)
- [x] Release `v0.6.0` (Vik's round 2 of 15 Dec: session fix, open sign-up, AI caps, Talk topics, image key)
