# Relay list — provenance and refresh

Source of truth for the relays probed by this project. Decision **D-009**: the
list is the upstream Bitchat *geographic* relay directory, versioned in this repo,
not fetched at runtime and not a submodule.

## File

| Field | Value |
|-------|-------|
| Path | `config/online_relays_gps.csv` |
| Upstream | `https://raw.githubusercontent.com/permissionlesstech/bitchat/<commit>/relays/online_relays_gps.csv` |
| Pinned commit | `04995f68e470a18d1fc99f86fa326c2a87bab4f2` (verified 2026-10-31) |
| Rows | 441 relays + header |
| Upstream sha256 | `811523100064820b024714eaf3bbe0a9ba99a3c257e453e01bc1bc0f3bf8401a` |

Provenance is duplicated inside the CSV as `#` comment lines, so a copy out of
this repo still carries its origin. The loader (`collector/src/relays.ts`) skips
those lines.

## Refresh

```bash
./scripts/refresh-relays.sh <upstream-commit>
```

The script refuses to overwrite the file if the upstream header changed, and
rewrites the provenance header (URL, commit, UTC fetch time, row count, sha256).
Automated refresh is deferred to phase 6 (CI), per D-009.

## Load-time normalization

- Upstream rows are **bare hosts** (`bitchat.nostr1.com`), not URLs. The loader
  prefixes `wss://` (a row that already has a scheme is kept, `http(s)` is mapped
  to `ws(s)`).
- `relay.damus.io` is appended by the loader: it is the only relay built into the
  Bitchat client that is missing from the CSV (D-009, verified 2026-10-31).
- Duplicates are removed by normalized URL. **Measured 2026-10-31**: the 441 rows
  are unique as raw text, but they normalize to **326 distinct endpoints** —
  115 rows repeat a host as `host` and `host:443`, and the URL parser drops the
  default `wss` port. 117 rows carry an explicit port (`:443` ×115, `:444`,
  `:8443`). See FACTS.md F1-1.

## Not verified

- The upstream file's license is **SIN VERIFICAR** (not read from the upstream
  repo). It is a list of public relay endpoints with city-level coordinates, not
  user data; it is reproduced here as a pinned data file with attribution.
- Whether the upstream directory is still accurate for any given relay is not
  verified by this project; the prober measures that.
