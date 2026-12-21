# PROJECT WATCHTOWER — Phase I audit (PR 0)

**Cycle:** C-532  
**Observation UTC:** 2026-12-21T17:35:01.974Z (snapshot-lite, remediation pass)  
**Custodian:** Michael Judan / kaizencycle  
**Status:** planning artifact — **no production activation**

This document records repository and runtime inventory for Watchtower Phase I. It is not ledger truth, GI validation, or execution authorization.

---

## 1. Live Terminal contract (snapshot-lite)

Fetched `https://terminal.mobius-substrate.com/api/terminal/snapshot-lite` at **2026-12-21T16:49:38.105Z**:

| Field | Observed |
|-------|----------|
| `ok` | true |
| `cycle` / `scan_cycle` | C-532 |
| `meta.cycle_source` | calendar |
| `deployment.commit_sha` | `7c4dc79fd99acbe303e7db0a72f9140725ea4f1e` |
| `deployment.environment` | production |
| `degraded` | true |
| `execution_authorized` | false |
| `lanes.echo.ok` | false |
| `quorum_semantics.seal_eligibility` | blocked |

**Pilot rule:** New Watchtower runs must resolve cycle from a fresh snapshot-lite response (suggested max age 5 minutes). If unreachable or malformed, skip Watchtower work; legacy cron continues unchanged.

Handoff spec observation (2026-12-21T16:41:34.254Z) noted the same production commit SHA; GI and lane fields may drift between reads — do not treat this doc as a live dashboard.

---

## 2. Workspace git inventory (agent VM, 2026-12-21)

| Repository | `git rev-parse HEAD` | Working tree |
|------------|----------------------|--------------|
| mobius-civic-ai-terminal | `dbf975ef98359b007b3646b707ef8f37a6b5f9af` | clean on `main` |
| Mobius-Substrate | `c20cdb272814397cfe9ee2fa232dd65aa7df938c` | clean on `main` |
| Civic-Protocol-Core | `0996247cf02fd9c56b18e5aad73187bee4e79938` | clean |
| mobius-browser-shell | `27f22f34165f4cbc67bb08f35d67a87250ebcab0` | clean |
| epicon | `00795db176c9302c6042f0e8af34dddc73f1188b` | clean |
| mobius-feed | `fdff1b0e9bdd5c6b7abd49b30d4429e72e64aea1` | clean |

Local Terminal HEAD **does not match** production `deployment.commit_sha`; deployment may be ahead or behind this checkout. Re-pin before merge/activation.

No Watchtower implementation existed in tree at audit time (`watchtower` path search: 0 files).

---

## 3. Scheduler inventory (configuration only)

### Terminal `vercel.json` (17 crons, UTC)

All at `*/30 * * * *` unless noted: heartbeat, promote, vault-attestation, sweep, **swarm**, journal-canonize, publish-oaa-snapshots, reattest-seals; echo-ingest `20 * * * *`; gi-refresh `45 1 * * *`; reserve-canon-append `30 0 * * *`; reserve-canon-integrity `0 1 * * *`; eve cycle-synthesize `15 0 * * *`; kv-watchdog `*/10 * * * *`; watchdog / track-r-p3-governance-intake / vault attest-sweep `0 */6 * * *`.

**Watchtower constraint:** No new cron. Due observation tasks register inside existing **`/api/cron/swarm`** runner only.

### GitHub Actions

Substrate, CPC, Terminal, Shell, and EPICON root workflow schedules match the handoff appendix (82 YAML files at audit time). Enablement and last-run outcomes were **not** verified via provider API in this PR — confirm in GitHub/Vercel dashboards before pilot start.

---

## 4. Reuse anchors (code)

| Concern | Primary location |
|---------|------------------|
| Swarm runner | `app/api/cron/swarm/route.ts` |
| Activation / agent identities | `lib/swarm/activation.ts` |
| Budget (non-transactional counters today) | `lib/swarm/budget.ts` |
| Micro sweep / signals fetch | `app/api/cron/sweep/route.ts`, `lib/signals/fetcher.ts` |
| ECHO intake | `app/api/cron/echo-ingest/route.ts`, `lib/echo/sources.ts` |
| Source auditor (legacy transport) | `lib/crawler/sourceAuditor.ts` |
| NET_EGRESS (observe-only global fetch wrap) | `lib/net/egress.ts`, `lib/net/egress-core.ts` |
| Badge / job capability schema | `lib/agents/badge/types.ts`, `docs/governance/AGENT_BADGE_PROTOCOL.md` |
| Evidence broker client | `lib/evidence/brokerClient.ts` |
| Substrate broker API | `Mobius-Substrate/apps/broker-api/src/routes/v1/evidence.ts` |

---

## 5. No-duplicate inventory

| In-flight / existing | Watchtower Phase I |
|----------------------|-------------------|
| Vercel cron matrix | **Reuse** — no duplicate schedulers |
| Swarm LLM adapters | **Extend** with bounded tool loop (PR 3) |
| ECHO / sweep HTTP fetch | **Share transport** where semantics align (PR 1) |
| Evidence Commons broker | **Reuse** resolve/candidate path (PR 2) |
| MCP public URL tools | **Do not expose** — internal dispatcher only |
| EPICON promote / CPC writers | **No auto-promote** from Watchtower candidates |
| Global `installEgressInstrumentation` | **Do not** add second monkey-patch; gateway enforces policy pre-I/O |

---

## 6. Feature flag defaults (proposed — inactive until Custodian approval)

See `lib/net/watchtower/config.ts` and `governance/epicon/intent/C-532-WATCHTOWER-PHASE-I.proposed.json`:

- `watchtower.enabled`: **false**
- `watchtower.dry_run`: **true**
- No grant activation; proposed capabilities marked `revoked: true` / `status: PROPOSED_NOT_ACTIVE`

---

## 7. Rollback

Disable Watchtower via environment flags only. Legacy cron paths must behave as before when flags are off (acceptance T01, T16).

---

## 8. Approvals required before pilot I/O

1. Custodian approval of intent record + policy hash  
2. Active, non-revoked read grants per agent  
3. CI green on PR 1–4 sequence  
4. Dry-run evidence, then canary per runbook §7  

*This audit does not authorize launch.*