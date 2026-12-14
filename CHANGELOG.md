# Changelog

All notable changes to facultyaihub.com. Format based on [Keep a Changelog](https://keepachangelog.com/), versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.4.0] - 2026-12-14

Changes requested by Vik on 13 Dec 2026, and his provisional intro video.

### Added
- Time Machine: introduction section with Vik's welcome video (provisional, 2:16): `webpages/media/intro.mp4` with poster `intro-poster.jpg`, no autoplay. The page keeps the video playing while it redraws (`data-keep` in `dc-lite.js`).
- Time Machine: buttons to ask each synthetic expert (dean, researcher, practitioner) to comment on the vision you wrote.
- Time Machine: "Latest visions" with the last 5 visions written by visitors. Visions of signed-in users are saved (`tm_visions`) and shown to everyone through `recent_visions()`, without user ids or emails.
- Tango: "Faculty Meeting" button: the three experts discuss the visitor's point among themselves, one after another, each reading the others.
- Talk: a synthetic chat for each discussion. The experts debate the question turn by turn until the visitor pauses or stops it; it pauses itself every 9 turns and only one debate runs at a time.
- Tool Kit: "What to Read Now" with three books (Amazon affiliate links): *How Learning Works* (Ambrose et al.), *Intentional Tech* (Bruff), *Co-Intelligence* (Mollick).
- Edge Function `tango`: kinds `chat`, `meeting`, `vision`, `debate`; conversations store their kind and show it in the history.

### Changed
- Menu on every page: Time Machine · Tango · Talk · Tool Kit. Teaching Studio left the main menu and is linked from Tool Kit > Resources.
- Time Machine: only 2027 and 2030 on the timeline. Until 2027 has its own texts and pictures it shows the starting-point scenario and photos (the 2026 files). 2035, 2040 and 2050 keep their texts and pictures and can be switched back on (`ACTIVE_YEARS`). Visions can be saved for 2027.
- Time Machine: the three pictures (aerial, building, classroom) are shown together; "Re-render with another vision" updates all three.
- Time Machine: the forecast sliders sit beside the vision text box (two columns on desktop, stacked on mobile).
- Tango: headline is now "It takes two to tango."; cards show the experts' photos; only one expert is active at a time.
- Talk: Vik's three discussions replace the previous mock threads, side by side with their chats below.
- The daily AI limit counts AI replies instead of visitor messages (default 60 per user per day).

### Removed
- Time Machine: the sections below the picture (persona, preferred future, assumptions, separate forecast, dialogue).
- Talk: topic filters and the "Start a discussion" form, which did not save anything.

## [0.3.0] - 2026-12-12

### Added
- Tango experts on Claude for signed-in users, each on a different low-cost model: Valentina Moreau on Claude Haiku 5.5, Marisol Echeverría-Hale on Claude Opus 5.5 (cheapest Opus), Tomás Alvarenga on Claude Sonnet 5.5 (`personas/personas.json`).
- Edge Function `tango`: checks the user, the AI switch, the daily limit and the monthly budget; asks the selected experts in parallel; saves every message with model, tokens and cost. Falls back to scripted replies when the AI can't be used.
- Conversation history (`/history`): each user sees their own conversations; superadmins can see everyone's, with the AI cost. Links from the account page and the admin page.
- Database: `tango_conversations`, `tango_messages` (readable by the owner and superadmins, written only by the server) and `tango_quota()`.
- End-to-end test `tests/tango-flow.test.mjs`.
- Sign-in rejects passwords known to be leaked (HaveIBeenPwned check).

### Changed
- Tango: each expert has an on/off switch in "Talking with" (the "All three" option is gone); replies consider only the experts that are on, and at least one stays on.
- Tango: each expert "thinks" for 2 to 3 seconds before answering, one after another, with a "thinking…" message.
- Tango: the note under the chat says whether replies are AI or scripted, with links to sign in or to the history.

## [0.2.0] - 2026-12-12

### Added
- User accounts on Supabase: sign in, password reset and change, editable display name (`/account`).
- Roles `superadmin`, `admin`, `user`, enforced by Row Level Security in the database; only superadmins change roles, and the last superadmin can't be removed.
- Global settings (AI on/off, daily limits, monthly budget) editable by superadmins.
- Admin page (`/admin`): user list with roles, global settings.
- Account button on every page.
- Public sign-up temporarily closed (notice on the account page) until a custom email server is configured.
- Database migrations, SQL tests, end-to-end API tests, `docs/operations.md`.
- Project structure: `docs/` (architecture, roadmap, operations), `CONTRIBUTING.md`, this changelog, Pull Request template, `supabase/` folder, `.gitattributes`.
- README sections on running the site locally and how changes get published.

### Changed
- Tango experts renamed: Dean Marisol Echeverría-Hale, Associate Professor Tomás Alvarenga (researcher), Adjunct Professor Valentina Moreau (practitioner). Cards show the academic title.
- Tango modes renamed: "Critical: they push back" and "Collaborative: they build on it" (ES: "Crítico" / "Colaborativo"); the expert button reads "Engage with the …" (ES: "Interactuar con …").
- Branch flow: changes go to `develop` and are released together to `main`; `main` is protected (pull request required).
- `build_site.py` writes Unix line endings, so rebuilding on Windows or Mac gives identical files.

## [0.1.0] - 2026-12-12

### Added
- Vik Murty's original design mock: Time Machine, Tango, Teaching Studio, Tool Kit and Talk pages, personas, static build for Vercel, fictional persona headshots.
