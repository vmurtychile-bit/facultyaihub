# facultyaihub.com — Preferred Futures

A bilingual (Spanish/English) site for professors who teach entrepreneurship and innovation, exploring preferred futures for teaching with AI. Built by Vik Murty as a DBA Preferred Futures project.

## Structure

```
webpages/     Page sources (Claude Design canvas format, .dc.html) and images
  TimeMachine.dc.html     Timeline 2026–2050, campus views, forecasts, visions, dialogue
  Tango.dc.html           Spar or converse with three synthetic experts
  TeachingStudio.dc.html  Link-out to the VIBE Teaching Studio
  ToolKit.dc.html         Resources, AI-in-higher-ed news agent, recommended tools
  Talk.dc.html            Forum on AI in education
  canvas.json             Canvas layout of the five pages
  images/                 UDD campus photos (2026) and edited future versions (2030–2050)
personas/     Persona definitions (bios, stances, draft system prompts)
site/         The deployable static website (built from webpages/), served by Vercel
  dc-lite.js              Tiny runtime that renders the page templates in the browser
build_site.py Rebuilds site/ from webpages/: run `python3 build_site.py` after editing a page
```

## Status
- Design mock: forms, chat replies and the news "Refresh" are simulated; nothing is saved yet.
- Hosting: Vercel serves `site/` (project root directory `site`, no build step).
- Live at https://facultyaihub.com (also https://facultyaihub.vercel.app).

## How changes get published
1. Work on a branch, never directly on `main`.
2. Open a Pull Request. Vercel builds a preview of the branch automatically.
3. Merging the Pull Request into `main` publishes it to facultyaihub.com within a few minutes.

Secret keys (AI, database) are never committed: they live in Vercel's environment variables.

## Notes
- Campus photos: Universidad del Desarrollo. Future-year images are edited versions of those photos.
- Classroom photos show identifiable students: get consent or blur faces before any public release.
- Tango personas are synthetic and must always be labelled as such.
