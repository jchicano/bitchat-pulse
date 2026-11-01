# Privacy Analysis

**Status:** DRAFT - use synthetic data or supervisor's own devices only. Never attempt to identify real users.

## Methodology
1. Review exported fields against contract (`docs/DATA_CONTRACT.md`) - only aggregates
2. Check geohash precision (max 5), K-gate (K≥5), no PII
3. Consider re-identification risk from sparse cells
4. Test with synthetic data

## What is exported (public)
- `meta.json`: counts, windows, versions
- `status.json`: relay URLs, health states, latencies, history
- `activity.json`: geohash (≤5), counts per hour/day, kind
- `anomalies.json`: geohash (≤5), counts, scores

## What is NOT exported
- Message content, pubkeys, nicks, event IDs, signatures, tags with user data

## Geohash precision
- Truncated to precision ≤ 5
- K-anonymity: cells with < 5 events not published
- Coarser cells reduce precision

## Risks & Mitigations
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Rare cell re-identification | Low | Medium | K≥5 gate, precision≤5, aggregates only |
| Relay metadata leakage | Low | Low | Relay URLs are public endpoints |
| Timing correlation | Low | Low | Only aggregates, no per-user timing |

## Results (synthetic)
With synthetic uniform data, no individual user identifiable. With real sparse data, K-gate prevents publication of small cells.

## Limitations
- Analysis based on contract and synthetic tests
- Real-world distribution may vary
- Cannot guarantee against all attacks
- Requires ongoing review

**Conclusion:** Privacy design is sound for aggregates. No PII exported.
