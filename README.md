# FreeGrim

[![CI](https://github.com/jimatap/freegrim/actions/workflows/ci.yml/badge.svg)](https://github.com/jimatap/freegrim/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](./LICENSE)
[![Artwork: CC BY-SA 4.0](https://img.shields.io/badge/Artwork-CC%20BY--SA%204.0-lightgrey.svg)](./LICENSING.md)
[![Support on Patreon](https://img.shields.io/badge/Patreon-Support%20GrimCircle-FF424D?logo=patreon&logoColor=white)](https://www.patreon.com/c/grimcircle/membership)

Free and Open Source Software (FOSS, free as in freedom) virtual tabletop for social deduction games, built with **Go + Gin + PostgreSQL + LiveKit / Cloudflare Realtime SFU** on the backend and **React + Vite + TypeScript** on the frontend.

The hosted **GrimCircle** service is powered by FreeGrim.

Source repository: https://github.com/jimatap/freegrim

![FreeGrim Grimoire and Town Circle](./frontend/public/features/grimoire-circle.png)

## Support the Project

FreeGrim is free as in freedom (GNU AGPLv3) and free to self-host with all features unlocked: you have the freedom to run, study, modify, and share it. If you want to support ongoing development, voice/video infrastructure, new artwork, and the hosted **GrimCircle** service, consider becoming a supporter on Patreon:

[![Support on Patreon](https://img.shields.io/badge/Support%20on%20Patreon-GrimCircle-FF424D?style=for-the-badge&logo=patreon&logoColor=white)](https://www.patreon.com/c/grimcircle/membership)

## Features

- **Real-Time Grimoire & Town Circle (Up to 4 Storytellers)**: WebSocket sync per room code with server-enforced privacy (players only see their own role; up to 4 Storytellers share Night Logs, reminders, bluffs, and disguised role assignments). Includes on-Grim Radial Fan quick-add reminders, death shrouds with Grim-only death-phase badges (`D2`/`N3`), one-click ghost votes, Blank Canvas 1-by-1 end-of-game reveals, and distinct Day / Night atmospheres.
- **Hearth & Shadow Mode**: Run two simultaneous scripts around one shared circle with a warm Hearth board, a cool Shadow board, companion twin-token badges on every seat, quick `Tab` flipping, and completely isolated roles, reminders, bluffs, votes, and night privacy per script.
- **Streaming-Safe Rooms & Undockable Workspace**: Protect live streams with optional Secret Knock links (`?k=` auto-stripped from the URL bar), stream-guard reveal popovers, Secret Vote mode, per-player Hide Portrait/Camera toggles, and BRB indicators. Detach any side drawer tab into a draggable, resizable floating window with hover/`Alt` GrimPeek transparency.
- **Live Voting & Vote Clock**: Raise hand (`Space`), live On the Block tracking with dynamic thresholds, Wanderer exile rules, ghost vote tracking, animated Vote Clock with configurable dial speeds and selectable pointers (`Clock Hands`, `Axe & Mace`, `Twin Daggers`), Secret Vote mode, and vote history.
- **Guided Night Sheet & Private Info Cards**: Step-by-step night order sheet with auto-generated Opening Evil Team Intro cards, live player card preview, interactive prompts, one-click Grimoire peeks, and hover/minimize GrimPeek.
- **Built-In Voice, Video, Camera Effects & Breakout Rooms (LiveKit / Cloudflare Realtime SFU)**: Town Square voice/video for up to 20 seats (15 players + 5 Wanderers) and unlimited spectators, on-device Auto-Frame Face & Background Blur, automatic Night camera pause, breakout rooms (**The Tavern**, **The Library**, **The Courtyard**, **Storyteller Sanctum**, and private rooms) with automatic room text-chat fallback, animated neighbor Whisper Trails, split Unspoiled/Spoiled Spectator Box chat, and Push-to-Talk (`V`, configurable).
- **Account-Owned Script Library & Visual Script Editor**: New accounts start with the original **Midnight Vigil** starter script (permanently deletable from your library). Signed-in Storytellers can build scripts in the browser with 80+ illustrated icons, save reusable Custom Characters, tweak roles mid-game with the Mini Character Editor, upload `.json` files in **ParlorSpec v0.3** format, load scripts via HTTPS URL, or import external scripts and draft ideas with optional Script Forge (local script files live in `/scripts/`, excluded from git).
- **Built-In Table Modifiers**: Synced timers and mechanics including **Swift Dusk** (day countdown), **Hearth Keeper** (break & debate timers), **Fair Coin** (cryptographic coin flip, dice roller & Rock-Paper-Scissors), **Whisper Curfew**, **Open Grave**, **Silent Witness**, and **Departed Guest**.
- **Personalization & Accessibility**: Three free token art styles (`Etched Woodcut`, `Painted Emblem`, `Engraved Line`), 16 free illustrated portraits + 3 MB animated GIF portraits for Supporters, four table themes, 30+ free Pride, Heritage, Wellness & Nature nameplate outlines, Reduced Motion & Disable GIF toggles, custom speaking glows, vote wax seals, local table ambience audio, and rebindable keyboard shortcuts.
- **Admin Console**: Dedicated `/admin` dashboard with live server health, active tables, WebSocket & media room usage, and user management.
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
- `SHOW_HOSTED_PAGES` (defaults to `false`, redirecting `/` straight to `/join`; set `true` to enable the marketing landing page at `/` plus `/contact`, `/privacy`, and `/terms` links)
- `CONTACT_FORM_URL` (optional Formspree or compatible JSON POST endpoint for `/contact`)
- `UMAMI_WEBSITE_ID` (optional; enables cookieless Umami Cloud analytics when set, disabled by default; override `UMAMI_SCRIPT_URL` for self-hosted Umami)
- `DATABASE_URL`
- `JWT_SECRET` (required in production, at least 32 characters; ephemeral random secret generated automatically in local dev)
- `CORS_ORIGIN`, `FRONTEND_URL`
- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (LiveKit Cloud or self-hosted, default **Lantern** relay)
- `CF_REALTIME_APP_ID`, `CF_REALTIME_API_TOKEN` (optional Cloudflare Realtime SFU **Cloudveil** relay, plus optional `CF_TURN_KEY_ID` / `CF_TURN_API_TOKEN`)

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
3. Configure `DATABASE_URL`, `JWT_SECRET`, `FRONTEND_URL`, `CORS_ORIGIN`, and optional `LIVEKIT_*` / `CF_REALTIME_*` / OAuth variables.

## Security

See [SECURITY.md](./SECURITY.md) for our vulnerability disclosure policy and production deployment security checklist.

## Licensing & Contributing

Copyright (c) 2026 **Artist Point LLC**.

- **Source code:** Licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)** (see [LICENSE](./LICENSE)).
- **Token, pointer & avatar `.webp` artwork (`frontend/public/images/`):** Licensed under **CC BY-SA 4.0** (see [LICENSING.md](./LICENSING.md)).
- **Audio assets:** Sourced under the **Pixabay Content License** (see [frontend/public/audio/SOURCES.md](./frontend/public/audio/SOURCES.md)).
- **Contributing:** Contributions require agreeing to our [Contributor License Agreement (CLA)](./CLA.md). See [CONTRIBUTING.md](./CONTRIBUTING.md) for details.
