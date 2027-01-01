# Contributing to FreeGrim

Thank you for contributing to **FreeGrim**! Please review our [Code of Conduct](./CODE_OF_CONDUCT.md) before participating in issues, discussions, or pull requests.

## Contributor License Agreement (CLA)

Before we can merge your pull request, you must agree to the [Contributor License Agreement (CLA)](./CLA.md) with **Artist Point LLC**. You keep copyright to your own code while granting Artist Point LLC permission to distribute and relicense contributions as part of FreeGrim and downstream offerings.

## Licensing

Please review [LICENSING.md](./LICENSING.md) before contributing:
- Source code is licensed under **GNU AGPLv3** ([LICENSE](./LICENSE)).
- Token, pointer, and avatar `.webp` artwork (`frontend/public/images/`) is licensed under **CC BY-SA 4.0**.
- Audio files in `frontend/public/audio/` are under the **Pixabay Content License**.
- Do not add third-party assets or dependencies with licenses incompatible with GNU AGPLv3.

## Development Guidelines

- Run backend tests before opening a PR: `cd backend && go test ./...`
- Run frontend typecheck and build before opening a PR: `cd frontend && npm run build`
- Run relevant Playwright E2E tests when changing UI flows: `cd frontend && npx playwright test`
- Avoid native browser dialogs (`alert`, `confirm`, `prompt`) in the frontend; use the themed in-app modals instead.
- Keep UI copy clean and consistent with the tabletop aesthetic.
