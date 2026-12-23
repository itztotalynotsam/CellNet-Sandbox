# Contributing to CellNet Sandbox

Thanks for your interest. Bug reports, ideas and pull requests are welcome.

## Report a bug or ask for a feature

Open an issue on GitHub: <https://github.com/itztotalynotsam/CellNet-Sandbox/issues>

- Say where it happened: desktop app (OS) or browser.
- Give the app version and clear steps to reproduce.
- Do not attach personal save files or world exports.

## Development setup

```bash
git clone https://github.com/itztotalynotsam/CellNet-Sandbox.git
cd CellNet-Sandbox
npm install
npm run dev
```

Requirements: Node.js 22 or newer and npm.

Check your change before you open a pull request:

```bash
npm run build        # typecheck + production build
npm run electron:start   # optional: test the desktop app
```

If you change the simulation core, also run the smoke checks with Bun:

```bash
bun scripts/smokeSim.ts
```

The script must print `ALL CHECKS PASSED`.

## Pull requests

- Keep one pull request focused on one topic.
- Follow the existing code style and file layout.
- Do not commit `dist/`, `release/`, `public/cesium/`, `node_modules/`, `.freebuff/`, Android build output (`android/build`, `android/app/build`, `android/.gradle`), or any save files or world exports.
- Describe what you changed and what you tested.
- UI changes: say what you checked in a browser or in the desktop app.

## Project structure

See the layout section in [README.md](README.md). The simulation lives in `src/sim/` and does not depend on React. UI panels live in `src/components/panels/` and are loaded lazily from `src/App.tsx`.

## License

By contributing, you agree that your work is released under the Apache License 2.0.
