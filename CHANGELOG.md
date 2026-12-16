# Changelog

All notable changes to facultyaihub.com. Format based on [Keep a Changelog](https://keepachangelog.com/), versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.6.1] - 2026-12-16

### Changed
- Intro: Vik's welcome video 2.2 (3:21), converted from .mov (HEVC, 183 MB) to MP4 H.264 720p (19.9 MB) so every browser plays it; new poster.
- Account: no "Change password" section; "Forgot password?" is a link under the sign-in form instead of a tab.

### Added
- Intro: Vik's AI Disclosure in the footer (English as written by Vik, Spanish translation).

## [0.6.0] - 2026-12-15

Round 2 of Vik's changes (15 Dec 2026): what broke before his class.

### Fixed
- Signed in, Tango, Talk and Time Machine behaved as if nobody was signed in (scripted replies, "Sign in to post a comment") while the menu showed the account. The pages' session check (`tango-bridge.js`) could wait forever on supabase-js's cross-tab session lock; now the session comes with the auth event, no check waits more than 8 seconds, every action checks the session again, the lock is per page, and supabase-js is served by the site (`js/vendor/`) instead of a CDN.
- When the AI fails, Tango and Time Machine show the error and its reason instead of a scripted reply. Scripted replies are only for visitors who are not signed in.
- Latest visions and the Talk threads load for everyone as soon as the page connects, signed in or not.
- Signing out no longer ends the session on the user's other devices.

### Added
- Sign-up is open: new accounts are confirmed at once (there is no email server yet). Email links go to https://facultyaihub.com.
- Talk: "Suggest a topic" for signed-in users; admins approve (it becomes a new thread) or reject it in Admin. Table `talk_questions`.
- Server-side AI caps, set in Admin: AI calls per day for the whole site (default 300), continuous-mode turns per run (12, the run stops by itself) and per day (36), on top of the per-user limits. Every AI call is logged in `ai_usage`.
- Admin: "AI use today" (calls, tokens and cost per function), suggested topics, and the image API key (superadmins): pasted once, checked with Mistral, stored in Supabase Vault, never shown again; "Test image generation" draws one picture.
- Edge Function `admin-ai` (image key status, save and test).

### Removed
- The Edge Function no longer accepts `debate`, the self-running Talk chats of v0.4.0 that kept calling the AI from visitors' browsers.
- Intro and Time Machine: "This site stays open after the course. Keep the conversation going."

## [0.5.0] - 2026-12-14

Changes requested by Vik on 14 Dec 2026 (round 1), and his new welcome video.

### Added
- Intro page (`index.html`): the welcome video and introduction, now the home page. Vik's new welcome video (3:40) with a new poster replaces the provisional one; the text says "a short welcome". Old links `/#picture` and `/#latest` go to the Time Machine.
- Time Machine: AI pictures for each vision. A signed-in user's vision gets three pictures (aerial, building, classroom) made once from the campus photo of that year and the vision's text, and stored in Storage (bucket `vision-images`). Edge Function `future-image` (Mistral image tool, secret `MISTRAL_API_KEY`), daily limit of renders per user (`images_daily_limit`, default 3).
- Talk: an open forum. Everyone sees the same three threads with Vik's questions; signed-in users post comments and delete their own; anyone signed in can ask an expert for one message (`talk_turns_daily_limit`, default 20 per day). Table `talk_messages`.
- Admin page: continuous mode (admins only) where the experts take turns in a Talk thread, up to 30 turns; moderation of visions (deletes the vision and its pictures); admins can change the daily limits. The AI switch and the monthly budget stay superadmin-only.
- Toolkit: screenshot of the VIBE Teaching Studio on its card, and book covers in What to Read Now (saved in `images/`).
- Theme (light/dark) and language are remembered on every page (`src/js/prefs.js`); without a saved choice they follow the device.

### Changed
- Menu: Intro · Time Machine · Talk · Tango · Toolkit ("Tool Kit" is now "Toolkit").
- Time Machine: five years on the timeline (2027, 2030 active; 2035, 2040, 2050 shown as "Coming soon"); "Re-render with another vision" shows another vision with its pictures and never calls the AI; the experts comment on the vision shown, without typing; compact sliders; scrollable latest visions.
- Tango: the conversation comes first, right under "It takes two to tango."; chat bubbles (you on the right, the experts on the left with photo, name and role); the chat scrolls to the last message; the expert cards are compact and below.
- Toolkit: Teaching Studio card title "Design AI powered learning experiences with VIBE Teaching Studio, pilot by Guillermo Paz and Professor Vik Murty". *How Learning Works* (2nd ed.) is credited to Lovett et al., as on its cover.
- Account: invitation links ask the new user to choose a password. Site URL is https://www.facultyaihub.com.
- Tango function: kinds `forum` and `forum_auto` (admins only); replies can be up to 1200 tokens (short replies were being cut off).

### Removed
- Talk: the synthetic debates that ran on their own for every visitor (replaced by the forum and the admin continuous mode).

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
