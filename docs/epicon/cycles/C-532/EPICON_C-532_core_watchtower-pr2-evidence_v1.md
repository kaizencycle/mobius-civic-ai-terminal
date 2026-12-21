# EPICON C-532 — Watchtower PR2 Evidence Commons (canonical intent copy)

```intent
epicon_id: EPICON_C-532_core_watchtower-pr2-evidence_v1
ledger_id: kaizencycle
scope: core
mode: normal
issued_at: 2026-12-21T17:50:00Z
expires_at: 2027-01-25T23:59:59Z

justification:
  VALUES INVOKED: Operator truth; federation cache before spend; provisional facts only.
  REASONING: Phase I requires broker resolve before any gateway fetch, provisional WATCHTOWER candidates, and FREE mock-acquire without auto-promote. Broker degradation must quarantine acquisition rather than invent packets.
  ANCHORS:
    - lib/net/watchtower/evidence-acquisition.ts
    - lib/evidence/brokerClient.ts
    - docs/governance/watchtower/MIGRATION_MATRIX.md
  BOUNDARIES: Does not wire swarm/cron, budgets, or CPC auto-promote; does not enable Watchtower by default.
  COUNTERFACTUAL: If acquisition bypasses broker resolve or persists unlicensed full text as publicPayload, revert and block merge.

counterfactuals:
  - If WATCHTOWER producer is rejected by broker schema, land backward-compatible Substrate schema before merge.
  - If broker is unreachable, fail closed with quarantine — no silent local packet fabrication.
```