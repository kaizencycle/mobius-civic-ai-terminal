# Watchtower Phase I — activation hold (C-532)

**Effective:** 2026-12-21  
**Authority:** Governance escalation / integrity watch

## Hold (P0)

Do **not** enable live Watchtower internet acquisition until:

1. **P0 authorization remediation** is merged on Terminal `main` (runtime policy fingerprint binding, agent↔grant binding, deadline enforcement).
2. **Substrate `#454`** (`WATCHTOWER` evidence candidate producer) is merged and deployed to the broker used by Terminal.
3. **Custodian** unrevokes proposed capabilities and publishes active pilot grants + matching `WATCHTOWER_POLICY_HASH`.
4. **Sentinel + consensus** gates pass on the activation PR set.

## Safe defaults (unchanged)

| Variable | Required value for hold |
|----------|-------------------------|
| `WATCHTOWER_ENABLED` | `false` |
| `WATCHTOWER_DRY_RUN` | `true` |
| `WATCHTOWER_ACTIVE_GRANT_ID` | unset |
| `WATCHTOWER_POLICY_HASH` | unset |

Dry-run broker resolve in development is permitted only with explicit operator intent and **no** live gateway fetch.

## CPC / ledger

Watchtower evidence remains **PROVISIONAL** — no auto-promote to authoritative ledger attestations without canonical CPC approval flows.