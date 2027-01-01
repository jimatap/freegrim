# Licensing & Attribution

Copyright (c) 2026 Artist Point LLC. All rights reserved except as expressly granted below.

FreeGrim is Free and Open Source Software (FOSS, free as in freedom): you are free to run, study, modify, and redistribute it under the terms below. Different parts of this repository are covered by different licenses as detailed below.

## 1. Source Code (GNU AGPLv3)

Unless otherwise noted, all source code in this repository (including `backend/`, `frontend/src/`, build configuration, and scripts) is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**.

See [LICENSE](./LICENSE) for the full license text.

Under Section 13 of the GNU AGPLv3, if you modify this software and run it on a server where users interact with it over a network, you must prominently offer those users a free, standard way to obtain the Corresponding Source of your modified version. You can configure the in-app source link via the `SOURCE_URL` environment variable.

## 2. Token, Pointer & Avatar Artwork (CC BY-SA 4.0)

All `.webp` artwork files in the following directories are Copyright (c) 2026 Artist Point LLC and licensed under the **Creative Commons Attribution-ShareAlike 4.0 International License (CC BY-SA 4.0)**:

- `frontend/public/images/tokens/painted/*.webp`
- `frontend/public/images/tokens/woodcut/*.webp`
- `frontend/public/images/pointers/*.webp`
- `frontend/public/images/avatars/*.webp`

Under CC BY-SA 4.0, you may copy, redistribute, remix, transform, and build upon these image files for any purpose, provided you give appropriate credit to **Artist Point LLC**, indicate if changes were made, and distribute any adaptations under the same **CC BY-SA 4.0** license.

Full license text: https://creativecommons.org/licenses/by-sa/4.0/legalcode

## 3. Audio Assets (Pixabay Content License)

All audio files in `frontend/public/audio/` are third-party soundscapes sourced from Pixabay under the **Pixabay Content License**. They are not licensed under GNU AGPLv3.

See [frontend/public/audio/SOURCES.md](./frontend/public/audio/SOURCES.md) for individual track sources and Pixabay IDs.

## 4. Trademarks & Hosted Brand Assets

The **GrimCircle** name, logos, and hosted branding assets (including favicons, app icons, and `frontend/public/og-image.jpg`) are trademarks or proprietary assets of **Artist Point LLC**. The GNU AGPLv3 license does not grant trademark rights or permission to use the GrimCircle name or branding for third-party hosted instances.

Self-hosted instances default to the **FreeGrim** project name when `APP_NAME` is not configured.
