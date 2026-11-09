# Third-party notices

This project is MIT-licensed (see `LICENSE`). It builds on the following
third-party work, which keeps its own license and terms.

## Data

- **Bitchat geographic relay directory** (`config/online_relays_gps.csv`,
  `relays-locations.json` derived from it): pinned copy of
  `relays/online_relays_gps.csv` from the Bitchat repository
  (permissionlesstech/bitchat, commit `04995f68`), with provenance recorded in
  `config/RELAYS.md` and in the CSV header. **The upstream file's license is
  NOT verified** — check the upstream repository before redistributing it
  beyond this project.

## Map

- **OpenFreeMap** dark vector tiles (`https://tiles.openfreemap.org/styles/dark`,
  no API key): tile service. Data © OpenStreetMap contributors
  © OpenMapTiles. Attribution is shown in the map control. See Q-012 in
  `docs/OPEN_QUESTIONS.md`.
- **MapLibre GL JS** (BSD-3-Clause): map rendering library
  (see `web/package.json` / `package-lock.json`).

## Dependencies

Runtime and development dependencies are declared in `package.json`,
`collector/package.json` and `web/package.json`, pinned in
`package-lock.json`. They are MIT/ISC/Apache-2.0/BSD licensed open source;
review `package-lock.json` for the exact list before redistributing.
