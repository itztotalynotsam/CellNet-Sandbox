# CellNet Sandbox

**An open-source cellular network builder game.** Build, operate and grow 2G, 3G, 4G and 5G networks on real OpenStreetMap geography, with real terrain and persistent buildings. Buy spectrum, deploy cells, compete with AI operators, negotiate roaming and B2B contracts, and watch your subscribers and finances change month by month.

[![Play in browser](https://img.shields.io/badge/play-in%20browser-22d3ee)](https://itztotalynotsam.github.io/CellNet-Sandbox/)
[![Download desktop](https://img.shields.io/badge/download-desktop-818cf8)](https://github.com/itztotalynotsam/CellNet-Sandbox/releases)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

## Play now

- **Browser (GitHub Pages):** <https://itztotalynotsam.github.io/CellNet-Sandbox/>
- **Desktop app (Windows, macOS, Linux):** download the latest installer from [Releases](https://github.com/itztotalynotsam/CellNet-Sandbox/releases).

The desktop app is an Electron wrapper of the same game. It runs offline for the app shell and stores saves on your computer. Map tiles, terrain and building data still load from the internet.

## Features

- **Real map, real terrain** — 2D MapLibre map and 3D Cesium view on OpenStreetMap data, with elevation from AWS Terrain Tiles and a persistent building store.
- **Radio simulation** — 3GPP propagation models, SINR-based throughput, carrier aggregation, interference, cell load, backhaul limits, devices and indoor loss. Click any point on the map to test signal and speed.
- **2G, 3G, 4G and 5G** — deploy GSM, UMTS (with HSPA research), LTE, 5G NSA and 5G SA. Deploy the right core: EPC, 5G Core, IMS, 2G/3G cores.
- **Spectrum and auctions** — acquire national licenses, bid in regulator auctions, trade on the secondary market, and explore frontier bands.
- **Network tech research** — 18 research projects, including HSPA and HSPA+ DC for better 3G, capacity, latency and radio improvements.
- **Operators and competition** — AI operators build, bid, price and borrow like you do. Configure their strategies.
- **Customers** — seven customer segments choose operators each month by coverage, speed, price, data, brand, reliability and 5G. Customer reactions show how they feel.
- **Business** — tariffs, fixed broadband, mobile app, advertising, roaming deals, B2B partnership contracts (for example rail or venue internet), marketing names (rename 4G, 5G SA and more) and branding.
- **Game modes** — Sandbox (free play, optional creative mode), Failing MNO turnaround, and a five-stage Career campaign.
- **Helper and settings** — an advisor panel tells you what to do next (you can turn it off), plus graphics presets: Performance, Normal and High-end.
- **Saves** — worlds are saved in your browser or app storage (IndexedDB). You can also export and import world JSON files.

## Quick start

1. Create a world. Pick a country, city, company type (MNO, infrastructure provider or MVNO) and game mode.
2. Open **Spectrum** and get a license (the default Slovakia sandbox starts with LTE Band 3).
3. Open **Network tech** and deploy the core you need (for example EPC for 4G and 5G NSA).
4. Open **Construction**, place a site on the map and deploy cells on it.
5. Check **Backhaul** so every site reaches your core PoP.
6. Set tariffs in **Subscribers**, then run the simulation. Watch **Economy**, **Customers** and **Analytics** each month.
7. Read the **advisor** on the right side for hints. Press the Help button for the full guide.

## Desktop app

The Electron main process serves the built `dist/` folder from a custom `app://` origin. Saves live in the Electron user-data folder on your computer.

```bash
npm install
npm run electron:dev     # Vite dev server + Electron window
npm run electron:start   # Build and run the desktop app
npm run electron:dist    # Build installers into release/ for the current OS
```

Installers are built automatically by GitHub Actions:

- `Deploy GitHub Pages` publishes the web build on every push to `main`.
- `Build desktop release` builds Windows, macOS and Linux installers and attaches them to a GitHub Release. It runs on tag push (`v*`), from the Actions tab, or on `main` when `package.json` has a new version without a tag.

To cut a release, bump `version` in `package.json`, commit, and push. You can also push a tag:

```bash
git tag v1.0.0
git push origin v1.0.0
```

Desktop builds are not code-signed. Windows SmartScreen and macOS Gatekeeper may show a warning.

## Development

Requirements: Node.js 22 or newer (also works on Node 26) and npm.

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm run build        # typecheck + production web build into dist/
npm run preview      # serve the production build on http://127.0.0.1:4173
npm run typecheck    # TypeScript check
npm run setup:icons  # rebuild icon PNG/ICO from build/icon.svg
bun scripts/smokeSim.ts   # simulation smoke checks (needs Bun)
```

`scripts/copy-cesium.mjs` copies Cesium static assets into `public/cesium` before dev and build. That folder is generated and is not committed. `public/cesium` and `dist` are ignored by git.

### Project layout

```
electron/          Electron main process (app:// protocol, window, menu)
src/sim/           Simulation: radio, coverage, spectrum, economy, customers, AI, research, partners, reactions, advisor
src/data/          Countries, bands, devices, segments, frontier spectrum
src/map/           2D MapLibre and 3D Cesium maps, buildings, terrain
src/store/         Zustand app store, IndexedDB persistence
src/components/    UI panels, modals, sidebar, top bar
scripts/           Cesium asset copy, icon build, simulation smoke test
build/             App icon source (icon.svg) and generated PNG/ICO
```

## Save data and privacy

- Saves are stored only on your device: IndexedDB `cellnet-sandbox` in the browser, and the app's local data folder in the desktop app.
- Save files and world exports are ignored by git through `.gitignore` (`saves/`, `exports/`, `*.cellnet.json`). Do not attach personal save files to issues.
- The game loads map tiles, terrain and building data from third-party services (OpenFreeMap / OpenStreetMap, AWS Terrain Tiles, Overpass API). No analytics or accounts are used.

## Data and disclaimers

CellNet Sandbox is an educational simulation game. Reference operators and spectrum data are simulation entities, not claims about real companies. Band definitions follow 3GPP specifications, but license data is indicative reference data, not a legal record. Radio models are simplified and do not emulate real telecom equipment.

## Contributing

Ideas, bug reports and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

[Apache License 2.0](LICENSE) © 2026 itztotalynotsam
