# Personas

| File | Persona | Used on |
|---|---|---|
| `dean.md` | Marisol Echeverría-Hale, Dean (synthetic) | Tango |
| `researcher.md` | Tomás Alvarenga, Associate Professor, Researcher (synthetic) | Tango |
| `practitioner.md` | Valentina Moreau, Adjunct Professor, Practitioner (synthetic) | Tango |
| `professor-persona.md` | The entrepreneurship and innovation professor | Time Machine |
| `personas.json` | **AI configuration of the three Tango experts**: model, price, instructions | Tango (Edge Function) |
| `images/` | Fictional headshots | Tango |

The three Tango experts are synthetic and must always be labelled as such on the site.

## Where each thing lives

- **What the AI says and which model it uses:** `personas.json`. After editing it, run `python3 build_site.py`
  (it regenerates `supabase/functions/_shared/personas.ts`) and redeploy the function (see `docs/operations.md`).
- **What the page shows** (bio, stance, scripted replies used without sign-in): `webpages/Tango.dc.html`, Vik's design.
- **The `.md` files:** human-readable profiles. Keep them in line with the two above.

## Models (a different one per expert, cheapest option of each family)

| Expert | Model | Price per million tokens (input / output) |
|---|---|---|
| Valentina Moreau, practitioner | Claude Haiku 5.5 | USD 0.10 / 0.50 |
| Marisol Echeverría-Hale, dean | Claude Opus 5.5 (cheapest Opus) | USD 4 / 20 |
| Tomás Alvarenga, researcher | Claude Sonnet 5.5 | USD 2 / 10 |

A typical reply costs between USD 0.0001 (Haiku 5.5) and about USD 0.006 (Opus 5.5).
