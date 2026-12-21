# EPICON C-532 — Watchtower PR3 swarm due lane (canonical intent copy)

```intent
epicon_id: EPICON_C-532_core_watchtower-pr3-swarm_v1
ledger_id: kaizencycle
scope: core
mode: normal
issued_at: 2026-12-21T19:15:00Z
expires_at: 2027-01-25T23:59:59Z

justification:
  VALUES INVOKED: Governed autonomy; bounded pilot scope; operator truth in cron surfaces.
  REASONING: Phase I due observations run only inside the existing swarm cron when Watchtower is explicitly enabled, only for activated pilot agents, reusing evidence-acquisition (broker-first, dry-run blocks fetch). No new cron entry or standalone internet gateway in this PR.
  ANCHORS:
    - app/api/cron/swarm/route.ts
    - lib/net/watchtower/swarm-due-lane.ts
    - lib/net/watchtower/due-observations.ts
    - docs/governance/watchtower/ACTIVATION_HOLD_C532.md
  BOUNDARIES: Does not enable Watchtower by default; does not bypass P0 context guard; does not auto-promote broker candidates; Substrate WATCHTOWER producer still required before live Evidence Commons.
  COUNTERFACTUAL: If due lane performs gateway fetch while WATCHTOWER_DRY_RUN=true or while watchtower disabled, revert.

counterfactuals:
  - If swarm route adds a parallel internet gateway, revert — single acquisition module only.
  - If due observations run for non-activated agents, tighten gating before merge.
```