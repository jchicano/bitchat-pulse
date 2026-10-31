#!/usr/bin/env bash
# Refresh the versioned copy of the upstream Bitchat geographic relay directory.
#
# Usage: scripts/refresh-relays.sh <upstream-commit>
#
# Decision D-009: the collector does NOT fetch relays at runtime and does not use
# submodules. The relay list is a versioned copy in config/ with a provenance
# header (source URL, upstream commit, fetch date, row count, sha256).
#
# The upstream file lists bare hosts (e.g. "bitchat.nostr1.com"); the collector
# normalizes them to wss:// when loading. relay.damus.io is added by the loader
# (see collector/src/relays.ts) because it is the only built-in relay missing
# from the upstream CSV.
set -euo pipefail

COMMIT="${1:-}"
if [ -z "$COMMIT" ]; then
  echo "usage: $0 <upstream-commit>" >&2
  echo "example: $0 04995f68e470a18d1fc99f86fa326c2a87bab4f2" >&2
  exit 64
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$REPO_ROOT/config/online_relays_gps.csv"
UPSTREAM="https://raw.githubusercontent.com/permissionlesstech/bitchat/${COMMIT}/relays/online_relays_gps.csv"

TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

curl -fsSL --max-time 60 "$UPSTREAM" -o "$TMP"

if ! head -1 "$TMP" | grep -q '^Relay URL,Latitude,Longitude'; then
  echo "unexpected upstream header; refusing to overwrite $OUT" >&2
  head -1 "$TMP" >&2
  exit 65
fi

ROWS=$(( $(wc -l < "$TMP") - 1 ))
SHA="$(shasum -a 256 "$TMP" | cut -d' ' -f1)"
FETCHED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

{
  echo "# Upstream source: $UPSTREAM"
  echo "# upstream_commit: $COMMIT"
  echo "# fetched_at: $FETCHED_AT"
  echo "# rows: $ROWS"
  echo "# upstream_sha256: $SHA"
  echo "# note: upstream lists bare hosts (no ws:// scheme); collector normalizes to wss://"
  echo "# note: license of the upstream file is NOT VERIFIED (see upstream repository)"
  echo "# refresh: scripts/refresh-relays.sh $COMMIT"
  cat "$TMP"
} > "$OUT"

echo "wrote $OUT ($ROWS rows, sha256 $SHA)"
