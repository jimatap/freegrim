# Changelog

All notable changes to FreeGrim will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.1] - 2027-01-01

### Added
- **Optional Umami Analytics via environment variables**: Added opt-in support for Umami Cloud (or self-hosted Umami) via `UMAMI_WEBSITE_ID` (and optional `UMAMI_SCRIPT_URL`, defaulting to `https://cloud.umami.is/script.js`), with automatic CSP allowlisting and `<script>` injection only when configured.
- **Privacy Policy update**: Documented cookieless Umami Cloud aggregate usage analytics in `/privacy`.

### Changed
- **Backend Go & Gin upgrade**: Upgraded `github.com/gin-gonic/gin` from `v1.10.0` to `v1.12.0`, bumped the Go module toolchain to `go 1.25.0`, and updated `Dockerfile` from `golang:1.23-alpine` to `golang:1.25-alpine` to match.

## [0.2.0] - 2026-12-28

### Security
- **Night-phase voice room privacy & closure**: Closed fixed side voice rooms (`Whisper Room 1`-`3`, `Sanctum`) automatically when Night begins, restricted Night voice whispers strictly to a single seated player and the Storyteller(s) via private rooms, and filtered `VoicePresence` in `State.ViewFor` so active Night Storyteller conversations are completely invisible to other players.

### Added
- **Guided Night Sheet live Player Preview**: Upgraded the Storyteller `NightOrderModal` to a 3-column layout with a real-time right-hand preview of the exact `Private Storyteller Card` (Info Card, Ask Player interactive prompt, or circular Grimoire Peek snapshot) plus an editable card title. All quick buttons now stage into the preview instead of firing immediately, so Storytellers can review everything before clicking Send.
- **Full-page Admin Console (`/admin`)**:
  - Added `GET /api/admin/overview` reporting live WebSocket connections, active tables, players/Storytellers/spectators, PostgreSQL user/game/script growth metrics, LiveKit RoomService voice/video rooms and participant counts, OpenRouter API spend & credit limits, server runtime health, and configured integration statuses.
  - Added a dedicated full-page Admin Console with **Overview & Usage** (with optional 15s auto-refresh) and a full-page **Users** management view with search, filters, invite/create, role and gratis tier editing, password reset, and deletion.
- **Fair Coin public coin flip & dice roller**: When the `Fair Coin` table rule is active, Storytellers can cast a server-side cryptographically random coin flip (`Heads`/`Tails`) or die roll (`d4`, `d6`, `d8`, `d10`, `d12`, `d20`, or custom `d2` to `d100`) with an optional reason, broadcasting an animated Parchment & Wax result overlay and sound effect to everyone at the table.
- **Interactive mechanics for all built-in Table Modifiers**:
  - **Swift Dusk**: Synced day countdown timer (`3m`, `5m`, or custom) visible to all players with pause/resume, `+1m`, urgent glow, and clocktower chime at dusk.
  - **Hearth Keeper**: Synced `Table Recess` break timer and `Debate Timer` visible to everyone on the table.
  - **Whisper Curfew**: Automatically closes private neighbor whispers and private side voice rooms once nominations begin (with Storyteller manual toggle and automatic reset at next dawn).
  - **Open Grave**: Automatically reveals an executed player's role token publicly during the day with an Open Grave reveal overlay.
  - **Silent Witness**: Public text-only feather seat badge (toggleable by the player or Storyteller) and a one-click Storyteller `Relay` button on private messages to broadcast them to Public Chat.
  - **Departed Guest**: Public `Departed` seat badge toggleable by the Storyteller without revealing the player's role.

### Changed
- **Distinct Warm Day vs. Cool Night phases & center Sun/Moon emblem**: Upgraded all four table themes with high-contrast warm sunlit Day palettes and cool starlit midnight Night palettes, and replaced the small pill icon with a single large rotating Sun (Day) or pulsing Crescent Moon & stars (Night) watermark in the center of the Town Circle.
- **Centered full-stage Whisper Room video**: Expanded whisper rooms into a centered full-stage overlay that dynamically scales from 1v1 up to 12+ participants while keeping the side book rails accessible. Clicking `✕ Leave` now exits the whisper directly back to Town Square (with a separate `Peek Circle` minimize pill), and player video cards show each player's speculative role/alignment guess (never other players' hidden roles) with 1-click access to the same Role Guess / Storyteller Seat modal as the Town Circle.
- **Storyteller Seat Modal**: Moved Storyteller seat controls out of the right drawer into a centered modal (`Nominate` default tab, `Reminders`, visual `Role` token grid with inline Disguise picker, and `Seat` management) with seat stepper arrows, a quick status strip including a 1-click `Change to Good` / `Change to Evil` alignment toggle for any seat (reflected visually on the seat token for Storyteller and player), removed the `Seat` tab from the right book rail, and disabled Storyteller raising/lowering of player hands.
- **Faster Vote Clock dial speeds**: Updated the default voting dial speed from `1.5s` to `1s` per seat, capped the slowest speed at `1.5s`, and updated the Storyteller dial speed presets to `0.25s`, `0.5s`, `0.75s`, `1s`, and `1.5s`.

### Fixed
- Kept the Town Circle centered in the viewport when pinning or unpinning the left and right drawers, while still sliding corner overlays (Vote Clock and Active Myths) clear of pinned drawers.
- Unified the top navigation menu across the landing (`/`) and join/host (`/join`) pages via a shared `SiteMenu` component so signed-in users, Preferences, Stats, Patreon controls, Admin Users / View As, and Sign Out are consistent on both pages.

## [0.1.0] - 2026-12-27

### Added
- **ParlorSpec v0.3.0 support**: Full import, export, and JSON Schema validation for ParlorSpec v0.3 scripts including `rules.distributions`, `rules.overflowTeam`, `role.setupModifiers`, range-based night actions (`minCount` / `maxCount`), and structured `{ label, description }` role reminders.
- **Disguised role privacy (Drunk, Lunatic, Marionette & custom roles)**: Added server-enforced `PerceivedRoleID` swapping in `State.ViewFor` so players assigned disguised roles never receive their true token. Added Storyteller manual/random disguise controls in the Custom Bag modal, Seat Inspector, and Grimoire `Sees:` pills.
- **Tooled leather book-rail binder drawers**: Replaced top drawer tab bars with full-height solid leather book rails on both left (`Bluffs`/`Role`, `Voice`, `Rules`) and right (`Script`, `Chat`, `Spec`, `Seat`, `Votes`) edges, dedicated Pin buttons below the tabs, and pulsing unread candlelight glow on `Chat` and `Spec`.
- **Storyteller Grimoire & Town Circle**: Interactive tabletop with seat drag-and-drop, reminder tokens, death shrouds, ghost votes, smooth Storyteller card fade into the left drawer when open, and a live Vote Clock with rotating pointers (`Clock Hands`, `Axe & Mace`, `Twin Daggers`).
- **Guided Night Phase & Private Info Cards**: Step-by-step night order sheet with in-play filtering, private info cards, and one-click Grimoire peeks.
- **Voice, Video, Whispers & Table Ambience**: LiveKit Town Square voice/video, private Whisper Rooms, neighbor whispers, Spectator Box, and local Table Ambience audio controls (Clocktower Bell, Hearth Fire, Evening Rain).
- **Personalization & Preferences**: Live Appearance preview, three free Token Art styles (`Etched Woodcut`, `Painted Emblem`, `Engraved Line`), free Pride & Heritage nameplate outlines, four table themes, custom speaking glows, vote wax seals, and rebindable keyboard shortcuts.
- **Visual Script Editor & Building Scripts guide**: Browser-based script builder with 80+ illustrated icons, ParlorSpec v0.3 export, HTTPS script loading, and Script Forge.
- **Semantic versioning & release tooling**: Added root `VERSION` file, `/api/health` version reporting, Lobby footer version display, and `npm run version:bump` script in `frontend/`.
