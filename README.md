# facultyaihub.com — Preferred Futures

A bilingual (Spanish/English) site for professors who teach entrepreneurship and innovation, exploring preferred futures for teaching with AI. Built by Vik Murty as a DBA Preferred Futures project.

Live at https://facultyaihub.com (also https://facultyaihub.vercel.app).

## Structure

```
webpages/        Page sources (Claude Design canvas format, .dc.html) and images
  Intro.dc.html           Home page: welcome video and introduction
  TimeMachine.dc.html     Timeline 2027–2050, campus views, visions with AI pictures, forecasts, expert comments
  Tango.dc.html           Private chat with three synthetic experts, one at a time or as a Faculty Meeting
  TeachingStudio.dc.html  Link-out to the VIBE Teaching Studio
  ToolKit.dc.html         Resources, AI-in-higher-ed news agent, What to Read Now
  Talk.dc.html            Open forum: three threads, comments and expert turns
  canvas.json             Canvas layout of the pages
  images/                 UDD campus photos, future versions, persona photos, Teaching Studio screenshot, book covers
  media/                  Intro video (intro.mp4) and its poster (intro-poster.jpg)
personas/        Persona definitions (bios, stances, draft system prompts) and headshots
site/            The deployable static website (built from webpages/), served by Vercel
  dc-lite.js              Tiny runtime that renders the page templates in the browser
src/             App code written by hand: account and admin pages, shared JS and CSS (copied into site/)
supabase/        Backend: database migrations and tests, Edge Functions (AI), sign-in settings
tests/           End-to-end checks through the public API
scripts/         Maintenance scripts
docs/            Architecture, roadmap, operations
build_site.py    Rebuilds site/ from webpages/
CONTRIBUTING.md  Branches, releases, how to go back to a previous version
CHANGELOG.md     What changed in each version
```

## Run it locally

Requirements: Python 3.

```
python3 build_site.py              # rebuild site/ after editing a page in webpages/
python3 -m http.server 3000 -d site
```

Then open http://localhost:3000.

## How changes get published
1. Create a branch from `develop`, open a Pull Request into `develop`.
2. When a set of changes is ready, a release Pull Request `develop` → `main` publishes it to facultyaihub.com within a few minutes.
3. Each release is tagged (`v0.1.0`, `v0.2.0`, …) and listed in `CHANGELOG.md`.

Details, and how to undo a change or a release, in [CONTRIBUTING.md](CONTRIBUTING.md). How the site, Supabase and the AI connect: [docs/architecture.md](docs/architecture.md). What's next: [docs/roadmap.md](docs/roadmap.md).

Secret keys (AI, database) are never committed: they live in Supabase Edge Function secrets.

## Status
- Live: accounts and roles, Tango experts on Claude with history, Talk forum, Time Machine visions.
- Time Machine AI pictures are ready but wait for the `MISTRAL_API_KEY` secret (see `docs/operations.md`).
- Still simulated: the news "Refresh" in Toolkit.
- Hosting: Vercel serves `site/` (project root directory `site`, no build step).

## Notes
- Campus photos: Universidad del Desarrollo. Future-year images are edited versions of those photos.
- Classroom photos show identifiable students: they will be replaced with images of fictional people before release.
- Tango personas are synthetic and must always be labelled as such.
