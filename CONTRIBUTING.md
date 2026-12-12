# Contributing

## Branches

| Branch | Purpose | Published? |
|---|---|---|
| `main` | What's live on facultyaihub.com | Yes, automatically by Vercel |
| `develop` | Everything ready for the next release | Preview only |
| `feat/…`, `fix/…`, `content/…`, `docs/…`, `chore/…` | One change each | Preview only |

1. Create a branch from `develop`: `git switch develop && git pull && git switch -c feat/short-name`.
2. Make small commits that explain why, e.g. `Add daily message limit to Tango`.
3. Open a Pull Request into `develop` and fill in the template.
4. Squash-merge into `develop`, so each change is one commit that is easy to revert.
5. Never push directly to `main`, never force-push.

## Releases and versions

Versions follow `vMAJOR.MINOR.PATCH` (for example `v0.2.0`), recorded as git tags and in `CHANGELOG.md`.

1. Update `CHANGELOG.md`: move the items under "Unreleased" to the new version.
2. Open a Pull Request `develop` → `main` titled `Release v0.2.0`.
3. After merging, tag it: `git tag -a v0.2.0 -m "v0.2.0" && git push origin v0.2.0`.

## Going back

- **Undo one change:** on GitHub, open the merged Pull Request and press "Revert". That creates a new Pull Request that undoes it.
- **Undo a whole release on the live site:** revert the release Pull Request on `main`. Vercel republishes the previous version in a few minutes.
- **Look at an old version:** `git switch --detach v0.1.0` (back with `git switch develop`).
- **Database changes** are never edited after they're applied: a fix is a new migration in `supabase/migrations/`.

## Editing pages

Pages are designed in `webpages/*.dc.html`. After editing one, rebuild the site and commit both:

```
python3 build_site.py
```

Don't edit files in `site/` by hand: the next build overwrites them.
App code that isn't part of Vik's designs (account, admin, AI) lives in `src/` and is copied into `site/` by the same build.
Backend tasks (migrations, tests, credentials) are in [docs/operations.md](docs/operations.md).

## Secrets

- Never commit API keys, tokens or passwords. Real values go in Supabase (Edge Function secrets).
- Copy `supabase/functions/.env.example` to `supabase/functions/.env` for local work; it's ignored by git.
- The Supabase URL and anon (publishable) key are public by design and can be in the code.
- If a secret is ever committed, tell the team right away and rotate it: deleting the commit is not enough.
