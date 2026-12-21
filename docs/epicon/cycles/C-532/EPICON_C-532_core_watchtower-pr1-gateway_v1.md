# EPICON C-532 — Watchtower PR1 gateway (canonical intent copy)

```intent
epicon_id: EPICON_C-532_core_watchtower-pr1-gateway_v1
ledger_id: kaizencycle
scope: core
mode: normal
issued_at: 2026-12-21T17:35:00Z
expires_at: 2027-01-25T23:59:59Z

justification:
  VALUES INVOKED: Operator truth; fail-closed authority; badges grant scoped participation not execution.
  REASONING: Phase I requires an internal InternetGateway with HTTPS registry-only fetch, pilot grant env binding, policy hash checks, and NET_EGRESS receipts before any swarm tool wiring. Defaults remain disabled and dry-run.
  ANCHORS:
    - lib/net/public-retrieval.ts
    - lib/net/watchtower/url-policy.ts
    - docs/governance/watchtower/THREAT_MODEL.md
  BOUNDARIES: Does not wire swarm/cron, Evidence Commons, budgets, or auto-promote; does not modify integrity sourceAuditor (legacy cron path unchanged).
  COUNTERFACTUAL: If live I/O is possible without WATCHTOWER_ACTIVE_GRANT_ID and WATCHTOWER_POLICY_HASH, revert and block merge.

counterfactuals:
  - If Intent Publication Gate rejects scope, split lib/net changes or refresh intent before merge.
  - If DNS pinning cannot be guaranteed, keep arbitrary fetch disabled (registered hosts only).
```