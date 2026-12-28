# FreeGrim

[![CI](https://github.com/jimatap/freegrim/actions/workflows/ci.yml/badge.svg)](https://github.com/jimatap/freegrim/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](./LICENSE)
[![Artwork: CC BY-SA 4.0](https://img.shields.io/badge/Artwork-CC%20BY--SA%204.0-lightgrey.svg)](./LICENSING.md)
[![Support on Patreon](https://img.shields.io/badge/Patreon-Support%20GrimCircle-FF424D?logo=patreon&logoColor=white)](https://www.patreon.com/c/grimcircle/membership)

Free and Open Source Software (FOSS, free as in freedom) virtual tabletop for social deduction games, built with **Go + Gin + PostgreSQL + LiveKit** on the backend and **React + Vite + TypeScript** on the frontend.

The hosted **GrimCircle** service is powered by FreeGrim.

Source repository: https://github.com/jimatap/freegrim

![FreeGrim Grimoire and Town Circle](./frontend/public/features/grimoire-circle.png)

## Support the Project

FreeGrim is free as in freedom (GNU AGPLv3) and free to self-host with all features unlocked: you have the freedom to run, study, modify, and share it. If you want to support ongoing development, voice/video infrastructure, new artwork, and the hosted **GrimCircle** service, consider becoming a supporter on Patreon:

[![Support on Patreon](https://img.shields.io/badge/Support%20on%20Patreon-GrimCircle-FF424D?style=for-the-badge&logo=patreon&logoColor=white)](https://www.patreon.com/c/grimcircle/membership)

## Features

- **Real-Time Grimoire & Town Circle**: WebSocket sync per room code with server-enforced privacy (players only see their own role; Storytellers see all roles, reminders, bluffs, and disguised role assignments). Includes drag-and-drop seating, death shrouds, ghost votes, and distinct Day / Night tabletop atmospheres.
- **Live Voting & Vote Clock**: Raise hand (`Space`), ghost vote tracking, animated Vote Clock with configurable dial speeds and selectable pointers (`Clock Hands`, `Axe & Mace`, `Twin Daggers`), vote thresholds, lock vote, and vote history.
- **Guided Night Sheet & Private Info Cards**: Step-by-step night order sheet with in-play filtering, live player card preview, interactive prompts, and one-click Grimoire peeks.
- **Built-In Voice, Video & Whispers (LiveKit)**: Town Square voice/video, centered full-stage Whisper Rooms, private neighbor whispers, Storyteller Sanctum, Night-phase voice privacy, Spectator Box, and Push-to-Talk (`V`, configurable) or Open Mic toggle. Works in preview mode when `LIVEKIT_*` env vars are unset.
- **Account-Owned Script Library & Visual Script Editor**: No scripts are bundled in the app by default. Signed-in Storytellers can build scripts in the browser with 80+ illustrated icons, upload `.json` files in **ParlorSpec v0.3** format, load scripts via HTTPS URL, or draft ideas with optional AI Script Forge (local script files live in `/scripts/`, excluded from git).
- **Built-In Table Modifiers**: Synced timers and mechanics including **Swift Dusk** (day countdown), **Hearth Keeper** (break & debate timers), **Fair Coin** (cryptographic coin flip & dice roller), **Whisper Curfew**, **Open Grave**, **Silent Witness**, and **Departed Guest**.
- **Personalization & Accessibility**: Three free token art styles (`Etched Woodcut`, `Painted Emblem`, `Engraved Line`), four table themes, Pride & Heritage nameplate outlines, custom speaking glows, vote wax seals, local table ambience audio, and rebindable keyboard shortcuts.
- **Admin Console**: Dedicated `/admin` dashboard with live server health, active tables, WebSocket & LiveKit room usage, and user management.
- **Self-Hosted Ready**: When `PATREON_CLIENT_ID` and `PATREON_CLIENT_SECRET` are unset, all hosting, theme, portrait, stats, and Script Forge features are unlocked for signed-in accounts by default.

## Quick Start with Docker Compose (Self-Hosting)

1. Copy `.env.docker-compose` to `.env` and set a strong `JWT_SECRET` (at least 32 characters, e.g., `openssl rand -hex 32`), a strong `POSTGRES_PASSWORD`, and optional `ADMIN_EMAIL` / `ADMIN_PASSWORD`:
   ```bash
   cp .env.docker-compose .env
   ```
2. Start FreeGrim and PostgreSQL:
   ```bash
   docker compose up -d --build
   ```
3. Open `http://localhost:8080`.
4. To also run a local LiveKit voice server alongside the app, uncomment `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` in `.env` and start with the `voice` profile:
   ```bash
   docker compose --profile voice up -d --build
   ```

## Local Development

### 1. Database (PostgreSQL)
```bash
createdb freegrim
```
The backend defaults to `postgres://localhost:5432/freegrim?sslmode=disable` (override with `DATABASE_URL`) and runs migrations automatically on startup.

### 2. Backend (Go + Gin)
```bash
cd backend
go run .
```
Runs on `http://localhost:8080`.

Key environment variables (see [.env.example](./.env.example)):
- `APP_NAME` (defaults to `FreeGrim`)
- `SOURCE_URL` (defaults to `https://github.com/jimatap/freegrim`, surfaced in the UI for AGPLv3 Section 13 compliance)
- `SHOW_HOSTED_PAGES` (defaults to `false`; set `true` to enable `/contact`, `/privacy`, and `/terms` links)
- `CONTACT_FORM_URL` (optional Formspree or compatible JSON POST endpoint for `/contact`)
- `UMAMI_WEBSITE_ID` (optional; enables cookieless Umami Cloud analytics when set, disabled by default; override `UMAMI_SCRIPT_URL` for self-hosted Umami)
- `DATABASE_URL`
- `JWT_SECRET` (required in production, at least 32 characters; ephemeral random secret generated automatically in local dev)
- `CORS_ORIGIN`, `FRONTEND_URL`
- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (LiveKit Cloud or self-hosted)

### 3. Frontend (React + Vite + TS)
```bash
cd frontend
npm install
npm run dev
```
Runs on `http://localhost:5173` (proxies `/api` and `/ws` to `:8080`).

## Deploying to Railway

1. Create a Railway project with a **PostgreSQL** service.
2. Deploy the repository root using [Dockerfile](./Dockerfile) and [railway.json](./railway.json).
3. Configure `DATABASE_URL`, `JWT_SECRET`, `FRONTEND_URL`, `CORS_ORIGIN`, and optional `LIVEKIT_*` / OAuth variables.

## Security

See [SECURITY.md](./SECURITY.md) for our vulnerability disclosure policy and production deployment security checklist.

## Licensing & Contributing

Copyright (c) 2026 **Artist Point LLC**.

- **Source code:** Licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)** (see [LICENSE](./LICENSE)).
- **Token & pointer `.webp` artwork (`painted/`, `woodcut/`, `pointers/`):** Licensed under **CC BY-SA 4.0** (see [LICENSING.md](./LICENSING.md)).
- **Audio assets:** Sourced under the **Pixabay Content License** (see [frontend/public/audio/SOURCES.md](./frontend/public/audio/SOURCES.md)).
- **Contributing:** Contributions require agreeing to our [Contributor License Agreement (CLA)](./CLA.md). See [CONTRIBUTING.md](./CONTRIBUTING.md) for details.
