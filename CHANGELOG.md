# Changelog

All notable changes to facultyaihub.com. Format based on [Keep a Changelog](https://keepachangelog.com/), versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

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
