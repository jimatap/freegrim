# Changelog

All notable changes to FreeGrim will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.0]

### Added
- **Hearth & Shadow Mode (two simultaneous scripts in one table)**:
  - Added a per-room **Hearth & Shadow Mode** toggle in Storyteller Table Preferences with a **Load Shadow Script** picker and an **End & Clear** confirmation when turning off (blocked while a Shadow nomination is active).
  - Carried a warm day look (**Hearth**) and cool night look (**Shadow**) across the Town Circle (with companion twin-token badges and quick `Tab` flipping), Script and Vote History drawer tabs, stacked player role cards, Seat Inspector, Guided Night Sheet, and private player night cards.
  - Isolated privacy, roles, reminders, bluffs, night masks, vote history, ghost-vote spending, and personal stat recording per game while keeping seats and voice rooms shared, with automatic board switching when a nomination starts.
- **Expanded Co-Storytelling (up to 4 Storytellers, shared Night Sheet, stealth Sanctum voice & ST broadcast chat)**:
  - Raised the Storyteller limit to **4 total Storytellers** (1 primary host + up to 3 Co-Storytellers via invite link or Spectator promotion), with responsive compact portrait scaling in `StorytellerCard` verified on Desktop and iPad viewports.
  - Made **Storyteller Sanctum** an ST and Grimoire-access voice lounge open both Day and Night, allowing Storytellers to discreetly invite players in without revealing Sanctum occupancy to Town while continuing to use the Guided Night Sheet.
  - Added **Storyteller broadcast messaging** (`Msg STs` / `Message Storytellers`) so players can message all Storytellers in one shared thread where any ST can reply, alongside optional 1-on-1 direct messages to an individual Storyteller.
  - Synced **Guided Night Sheet** step checkmarks, sender attribution (`sentByName`), per-role `Sent` / `Waiting` / `Replied` indicators, and a full shared **Night Conversation Record** (`Night Log`) across all Storytellers so player replies are never lost when switching between roles.
- **Away-in-voice seat indicator & Request to Join button**: Players and Storytellers who step into a breakout voice/whisper room now show a dimmed portrait, dashed brass ring, and centered room pill (`Whisper 1`-`3`, `Sanctum`, or `Private`) on their Town Circle seat and Storyteller card, with an inline **Request to Join** (or **Requested ×** / **Join**) button when eligible, while preserving Night privacy.
- **In-place Sign In on Script Editor, Admin Console, Features & Site Menu**: Added a global `GlobalAuthModal` so users can sign in directly from the Script Editor (via the header Sign In button, Save to Library, or Script Forge without losing unsaved drafts), Admin Console, Features page, and shared Site Menu.
- **Script Editor hover help tooltips**: Added `?` help icons across the Script Editor (metadata, script status effects, role roster, setup modifier, teams, modifier types, ability text, token icons, night order & guided prompts, reminder tokens, jinxes, and Script Forge) with Parchment & Wax hover/tap explanations.
- **30-minute voice inactivity disconnect**: Automatically disconnects idle LiveKit voice & video sessions after 30 minutes with no table actions (while keeping the game table open and intact), showing a silent-until-needed "Still Playing?" prompt at 25 minutes so any user can extend by 30 minutes, and a "Voice Disconnected" prompt with a one-click Rejoin button afterward.
- **16 free built-in illustrated avatars & hosted custom uploads**: Added 16 free illustrated portraits selectable by all players, Storytellers, and guests (with live updates on the table), and moved Supporter custom portrait uploads to `/api/avatars/:id` backed by PostgreSQL.
- **Privacy-safe Whisper Trails**: Added animated visual whisper pulses traveling between seated neighbors when private neighbor whispers are exchanged (exposing zero message text), with customizable trail styles in Preferences.
- **Replies on Info and Grimoire night cards**: Players can now send a direct reply to the Storyteller from private Info and Grimoire night cards in addition to interactive prompts.
- **Illustrated Fair Coin artwork**: Added painted and woodcut Heads/Tails coin artwork for Fair Coin flips matching the active token art style.
- **Advanced token-only Script Drawer mode**: Added an account-wide `Advanced` checkbox in the Script Reference drawer header that condenses each team into a compact 4-column grid of circular role tokens with curved names, hover tooltips for full ability text, and one-click Myth activation for Storytellers.
- **Optional Umami Analytics via environment variables**: Added opt-in support for Umami Cloud (or self-hosted Umami) via `UMAMI_WEBSITE_ID` (and optional `UMAMI_SCRIPT_URL`, defaulting to `https://cloud.umami.is/script.js`), with automatic CSP allowlisting and `<script>` injection only when configured.
- **Privacy Policy update**: Documented cookieless Umami Cloud aggregate usage analytics in `/privacy`.

### Changed
- **Spectator-first onboarding & 20-seat Wanderer support**: Everyone joining a table now enters as an unspoiled Spectator by default (with no spectator cap), with a one-click **Take a Seat** button to sit down into the circle (up to 15 standard seats) and Storyteller controls to seat up to 5 additional **Wanderers** (20 total seats) or promote spectators to Co-Storyteller; LiveKit voice/video permissions refresh automatically when sitting down, standing up, or changing roles.
- **Nomination pointer sizing & fade-in sweep copy**: Dynamically sized the Clock Hands, Axe & Mace, and Twin Daggers pointer stage to stay cleanly inside the inner ring of role tokens across all player counts and viewports, and kept both the nominee and nominator pointers anchored during timed votes while spinning a glowing fade-in copy of the nominee pointer that merges back into place at the end of the sweep.
- **Town Circle layout, guest nameplates & token-pod collision handling**: Refined Town Circle seat layout and reminder token pod spacing to prevent overlaps, and enabled free Pride & Heritage nameplates to update live for guests as well as signed-in players.
- **Default Vote History visibility**: New tables and accounts now default `ShowVoteHistory` to off (`false`) until enabled by the Storyteller.
- **Display Name / Handle onboarding clarity**: Updated sign-up, OAuth, and invite forms to clarify that your Display Name / Handle is shown at the table and no real name is required.
- **Features page & asset organization**: Added a Built-In Video & Voice showcase section to `/features`, refreshed feature screenshots, and consolidated static token, pointer, and avatar images under `/images/`.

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
