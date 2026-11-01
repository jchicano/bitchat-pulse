# Relay Reliability

**Status:** DRAFT - based on observed data where available.

## Question (Q-006)
What percentage of relays used by Bitchat are reliable?

## Methodology
- Track relay health over time via classifier
- Classify: OK, DEGRADADO, DOWN, INCOMPATIBLE, SILENCIOSO
- Consider handshake/EOSE latency, event flow
- Account for biases (geographic, network, sampling)

## Observations (from FACTS)
- 327 relays seen in snapshot (2026-11-01)
- Health tracked in `status.json` history
- Some relays incompatible or down

## Biases
- Only relays we connect to/probe
- Network location affects latency
- Sampling window affects results
- NIP-66 coverage incomplete

## Results
*To be filled with real data from production runs.*

## Recommendation
Run collector for extended period (>=7 days) before publishing percentages.
