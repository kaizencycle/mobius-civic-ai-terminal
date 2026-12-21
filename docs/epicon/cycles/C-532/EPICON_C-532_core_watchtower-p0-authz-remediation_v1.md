# EPICON C-532 — Watchtower P0 authz remediation

```intent
epicon_id: EPICON_C-532_core_watchtower-p0-authz-remediation_v1
ledger_id: kaizencycle
scope: core
mode: normal
issued_at: 2026-12-21T18:45:00Z
expires_at: 2027-01-25T23:59:59Z

justification:
  VALUES INVOKED: Operator truth; fail-closed authority; canon→runtime binding.
  REASONING: Merged Watchtower code must bind ctx.policyHash and WATCHTOWER_POLICY_HASH to the computed transport fingerprint, bind grantId to agent capability, and enforce deadline/window checks before any live I/O or cache reuse.
  ANCHORS:
    - lib/net/watchtower/context-guard.ts
    - lib/net/watchtower/grant-registry.ts
    - docs/governance/watchtower/ACTIVATION_HOLD_C532.md
  BOUNDARIES: Does not enable Watchtower; does not merge Substrate broker schema; activation hold remains until Custodian + consensus.
  COUNTERFACTUAL: If env policy hash can override computed fingerprint, revert and block merge.

counterfactuals:
  - If Sentinel or EPICON gate rejects scope, refresh intent before merge.
  - If live I/O is enabled without hold checklist complete, treat as governance incident.
```