# C-525 — Federation Cycle drift report (audit only)

**Date:** 2026-12-14  
**Custodian:** Michael Judan  
**Agents:** ATLAS × ZEUS  
**Witness:** ECHO  
**Priority:** P0 — Federation consistency  
**Status:** Audit deliverable — **no reconciliation code changes in this document**

---

## Executive summary

Mobius already declares **Terminal** as authoritative for `current_cycle` and publishes `MOBIUS_CYCLE_STATE_V2` on a ten-minute cadence. Live verification confirms **operational Cycle C-525** on 2026-12-14. Several federation consumers still present **stale operational Cycle values**, **internally inconsistent pulses**, or **independent calendar writers** that can advance `current_cycle` without reading Terminal’s publication. Historical ledger cycles (for example sealed chain tip **C-372**) are **correct** and must not be rewritten.

This report separates **operational current Cycle** surfaces from **historical / sealed** references and proposes remediation for human review before implementation.

---

## Canonical reference (verified 2026-12-14)

| Layer | Location | Observed | Notes |
|-------|----------|----------|-------|
| **Primary live** | `GET https://mobius-civic-ai-terminal.vercel.app/api/terminal/snapshot-lite` | `cycle: C-525` | `timestamp: 2026-12-14T15:14:25.547Z`; `meta.cycle_source: calendar`; `degraded: true` |
| **GitHub mirror** | `kaizencycle/mobius-civic-ai-terminal` → `ledger/cycle-state.json` @ `origin/main` | `cycle: C-525` | `as_of: 2026-12-14T10:49:38.020Z`; schema `MOBIUS_CYCLE_STATE_V2` |
| **Declared authority** | `mobius.yaml` → `pulse.authoritative_for` | includes `current_cycle` | Publisher: `.github/workflows/publish-cycle-state.yml` (cron `*/10 * * * *`) |
| **Calendar canon** | `lib/eve/cycle-engine.ts`, `lib/terminal/cycle.ts` | C-0 = 2025-07-07 00:00 **America/New_York** | One Cycle per calendar day (EST/EDT) |
| **Historical ledger tip** | `ledger/cycle-state.json` → `hot.chain_tip.cycle` | **C-372** | Sealed chain tip — **not** operational current Cycle |

---

## Drift taxonomy

| Class | Meaning |
|-------|---------|
| `STALE_OPERATIONAL` | Field claims **current** operational Cycle but lags authoritative C-525 |
| `INDEPENDENT_INCREMENT` | Workflow or script advances Cycle locally without Terminal publication |
| `DUAL_AUTHORITY` | Parallel calendar formulas or writers that can diverge after timezone / schedule skew |
| `INTERNAL_INCONSISTENCY` | Multiple “current” Cycle values within one repo or artifact |
| `EDITORIAL_LAG` | Editorial summary frozen at an old Cycle while arithmetic pointer moved |
| `FALSE_LOCAL_CONSISTENCY` | Internal checks pass (e.g. LATEST == `cycle.json`) but both disagree with Terminal |
| `HANDOFF_CONTEXT_DRIFT` | Agent PRs / templates cite wrong Cycle for **new** operational intents (not historical IDs) |
| `HISTORICAL_PRESERVE` | Correct historical reference — **no remediation** |

---

## Repository drift table

**Expected operational Cycle:** `C-525` (Terminal published, 2026-12-14)  
**Evidence timestamp:** live snapshot `2026-12-14T15:14:25Z`; GitHub mirror `as_of` `2026-12-14T10:49:38Z`

### kaizencycle/mobius-civic-ai-terminal

| File | Line(s) | Observed | Expected | Source / timestamp | Classification | Proposed remediation | PR / commit |
|------|---------|----------|----------|--------------------|----------------|------------------------|-------------|
| `mobius.yaml` | `pulse.authoritative_for` | declares `current_cycle` | (authority) | repo canon | — | None — enforce downstream | — |
| `.github/workflows/publish-cycle-state.yml` | 1–40 | fetches snapshot-lite → writes `ledger/cycle-state.json` | sync not increment | workflow design | — | Keep; add federation CI consumer tests (Task 4) | — |
| `ledger/cycle-state.json` | 6–8 | **C-525** @ `origin/main` | C-525 | GitHub main; workflow publish | — | None on main; ensure schedule healthy | [`main` mirror](https://github.com/kaizencycle/mobius-civic-ai-terminal/blob/main/ledger/cycle-state.json) |
| `ledger/cycle-state.json` | `hot.chain_tip.cycle` | **C-372** | C-372 (historical) | cycle-state V2 | `HISTORICAL_PRESERVE` | Do not promote to “current” in UI copy | — |
| `CURRENT_CYCLE.md` | generated block | **C-525** @ `origin/main` | C-525 | gen-cycle-docs from cycle-state | — | Regenerated on publish; no hand-edit | — |
| `CURRENT_STATE.md` | generated block | **C-525** @ `origin/main` | C-525 | same | — | same | — |
| `lib/eve/cycle-engine.ts` | 27–48 | computes calendar Cycle | must match published snapshot | EST epoch | `DUAL_AUTHORITY` (runtime compute vs published mirror) | Runtime must **prefer** published cycle-state when serving federation contract; calendar compute remains fallback with provenance | — |
| `app/api/terminal/snapshot-lite/route.ts` | (meta) | `cycle_source: calendar` | Terminal authority | live snapshot | — | Expose freshness + optional mirror `fetched_at` alignment in Task 2 contract | — |

### kaizencycle/Mobius-Substrate

| File | Line(s) | Observed | Expected | Source / timestamp | Classification | Proposed remediation | PR / commit |
|------|---------|----------|----------|--------------------|----------------|------------------------|-------------|
| `cycle.json` | 2–3, 13–15 | **C-524** (`date: 2026-12-13`) | C-525 | `last_updated: 2026-12-13T18:58:37Z`; `updated_by: mobius-bot-state-sync` | `STALE_OPERATIONAL` + `INDEPENDENT_INCREMENT` | Replace writer to **consume** Terminal `cycle-state.json` or snapshot-lite; stop local `Advanced C-523 → C-524` notes | [workflow](https://github.com/kaizencycle/Mobius-Substrate/blob/main/.github/workflows/mobius-bot-state-sync.yml) |
| `scripts/run_state_sync.py` | 29–46 | `compute_cycle_id(today)` → writes `current_cycle` | consume Terminal | daily job | `INDEPENDENT_INCREMENT` | Fetch canonical resolver; on failure retain last + `stale` | — |
| `scripts/state_sync_cycle.py` | 20–21, 47–49 | anchor `C-288` @ `2026-04-21` formula | align with Terminal EST epoch only via publication | Python writer | `DUAL_AUTHORITY` | Deprecate local increment; use published Cycle id + provenance fields | — |
| `ledger/mobius-pulse.json` | 4–5 vs 12–16 | top `cycle: C-523` vs `terminal_snapshot.cycle: C-524` | C-525 consistent | `updated_at: 2026-12-13T18:38:57Z` | `INTERNAL_INCONSISTENCY` + `STALE_OPERATIONAL` | Derive pulse `cycle` from Terminal publication only | — |
| `docs/STATE_OF_THE_SUBSTRATE_LATEST.md` | 3–4, 24–27 | **C-416** editorial | C-525 for “current” banner **or** explicit “live strip only” | Updated 2026-08-28 | `EDITORIAL_LAG` | EPICON editorial catch-up **or** remove static Cycle header in favor of `<mobius-proof>` live strip only | EPICON_C-416_GOV (historical) |
| `mkdocs.yml` | 127 | `current_cycle: C-416` | match operational pointer post-sync | build config | `EDITORIAL_LAG` + `FALSE_LOCAL_CONSISTENCY` with `cycle.json` | After Substrate consumes Terminal, bump mkdocs mechanically | — |
| `scripts/check-cycle-pointer.mjs` | 26–39 | enforces LATEST == `cycle.json` == mkdocs | federation truth | CI | `FALSE_LOCAL_CONSISTENCY` | Extend tripwire: **operational** files must match Terminal mirror within SLA | — |
| `cycle.json` `notes` | (tail) | “Advanced C-523 → C-524” | must not imply merge-driven advance | bot commit | `INDEPENDENT_INCREMENT` | Change note template to cite Terminal `as_of` / `source` | — |

### kaizencycle/mobius-browser-shell

| File | Line(s) | Observed | Expected | Source / timestamp | Classification | Proposed remediation | PR / commit |
|------|---------|----------|----------|--------------------|----------------|------------------------|-------------|
| `public/world/current-cycle.json` | 2 | **C-523** | C-525 | committed static | `STALE_OPERATIONAL` | Refresh via `fetch-hive-world` / Terminal path; attach provenance | — |
| `public/world/hive-world-pulse.json` | 10, 21–25 | **C-524** / nested **C-523** | C-525 | mixed fields | `INTERNAL_INCONSISTENCY` | Single resolver output for all world JSON | — |
| `public/world/events/signal-fog.json` | 19 | **C-523** | C-525 or historical event id | static | `STALE_OPERATIONAL` if labeled current | Clarify event Cycle vs operational Cycle | — |
| `.github/workflows/fetch-hive-world.yml` | 23–25 | pulls snapshot-lite | correct upstream | workflow | — | Verify job running + commit artifacts; add CI drift test | — |
| `hooks/useHiveWorld.ts` | 100–108 | fallback local bundle | show stale with badge | runtime | `STALE_OPERATIONAL` (UX) | Render freshness + `source` from JSON (Task 3) | — |

### kaizencycle/Civic-Protocol-Core

| File | Line(s) | Observed | Expected | Source / timestamp | Classification | Proposed remediation | PR / commit |
|------|---------|----------|----------|--------------------|----------------|------------------------|-------------|
| `ledger/app/main.py` | 437–444 | `_current_cycle()` from env / `gi_state` | consume operational Cycle for **new** events | deploy-time | `DUAL_AUTHORITY` (optional) | Wire deploy or pulse reader to Terminal publication; **do not rewrite** sealed history | — |
| Sealed records / journals | (various) | C-372, C-367, … | unchanged | ledger | `HISTORICAL_PRESERVE` | None | — |

### kaizencycle/epicon

| File | Line(s) | Observed | Expected | Source / timestamp | Classification | Proposed remediation | PR / commit |
|------|---------|----------|----------|--------------------|----------------|------------------------|-------------|
| `scripts/init-repo.sh` | 88 | template `Cycle: C-177` | C-525 for **new** repo bootstrap default | scaffolding | `HANDOFF_CONTEXT_DRIFT` (template only) | Template should say “resolve from Terminal publication” not fixed Cycle | — |
| Open agent PR bodies (epicon) | — | **C-151** (Mobius PR template habit) | C-525 for operational intents | conversation / PR metadata | `HANDOFF_CONTEXT_DRIFT` | EPICON intent IDs: optional published-cycle field; Guard stays offline-capable | PR #30, #31 (open) |

### kaizencycle/mobius-feed

| File | Line(s) | Observed | Expected | Classification | Proposed remediation |
|------|---------|----------|----------|----------------|------------------------|
| `docs/ADR-001-reference.md` | 120 | “this cycle (C-390)” | contextual historical | `HISTORICAL_PRESERVE` | None unless presented as current |

### Other consumers (spot check)

| Repo | Finding |
|------|---------|
| `mobius-civic-ai-terminal` workspace clones | Pre-pull working trees showed **C-524** while `origin/main` was **C-525** — operator confusion, not authority drift |
| `Mobius-Substrate` `STATE/CYCLE.txt` | Matches `cycle.json` (**C-524**) — consistent locally, stale vs Terminal |

---

## Architectural findings (merge / workflow audit)

1. **`mobius-bot-state-sync` (Substrate)** independently computes and commits `cycle.json` daily (`canon: C-NNN daily state sync [skip ci]`). This is a **second publisher** of operational Cycle, not a mirror of Terminal `ledger/cycle-state.json`.
2. **Terminal `publish-cycle-state`** correctly **synchronizes** from snapshot-lite; it does not invent Cycle from git history.
3. **Browser shell `fetch-hive-world`** is designed to pull Terminal snapshot-lite but **committed artifacts lag** (C-523/C-524), indicating schedule failure, skipped commits, or manual deploy without regen.
4. **Substrate `check-cycle-pointer.mjs`** prevents README/LATEST/mkdocs skew against `cycle.json` but does **not** detect federation drift against Terminal **C-525**.
5. **Dual calendar math**: Terminal uses EST genesis **2025-07-07**; Substrate writer uses anchor **C-288 @ 2026-04-21**. Values can match on a given UTC day but **rollover boundaries** and job timing produced **C-524 on 2026-12-13** vs Terminal **C-525 on 2026-12-14**.
6. **No evidence** that GitHub merges use commit-count Cycle derivation in Terminal or CPC; primary risk is **scheduled bots** and **stale static JSON**.

---

## Proposed reconciliation plan (for review — not implemented)

### Task 2 — Canonical Cycle resolver (shared consumer contract)

Minimum fields for all operational consumers:

- `cycle`, `source`, `as_of`, `fetched_at`, `schema_version`, `freshness` (`live` | `stale` | `unavailable`)

Rules: Terminal authority; no local increment; stale on outage; reject unexpected regression pending human reconciliation; preserve ledger seals.

**Reuse:** `ledger/cycle-state.json` (`MOBIUS_CYCLE_STATE_V2`) and/or live snapshot-lite.

### Task 3 — Federation sync (ordered)

1. **Substrate:** Retire `compute_cycle_id` as authority; `mobius-bot-state-sync` copies Terminal publication + provenance; keep `journals/cycles/*.json` historical.
2. **Browser shell:** Regenerate world JSON from resolver; UI shows freshness badge.
3. **CPC:** New attestations reference operational Cycle from env or pulse consumer; sealed rows untouched.
4. **EPICON:** Intent templates document Cycle resolution; Guard tests keep historical fixture cycles.

### Task 4 — CI regression (cross-repo)

- Canonical fetch parse test  
- EST midnight rollover (existing Terminal engine tests as golden)  
- Stale snapshot when Terminal 5xx  
- Malformed `C-` labels  
- Regression guard (C-525 → C-524 reject)  
- Same-Cycle multiple merges allowed  
- Historical file immutability spot checks  

---

## Acceptance criteria mapping

| Criterion | Audit result |
|-----------|----------------|
| Single operational Cycle reference | **Fail** — Substrate C-524, shell C-523/C-524, pulse inconsistent |
| No merge independently advances Cycle | **Pass** (git); **Fail** (Substrate bot writer) |
| No historical sealed rewrites | **Pass** — C-372 chain tip preserved |
| No fabrication on outage | **Partial** — Substrate still computes locally |
| Freshness + provenance on sync paths | **Partial** — Terminal strong; consumers weak |
| CI passes | Not re-run federation-wide in this audit |
| Human approval before merge | **This PR is audit-only** |

---

## Constitutional boundary (unchanged)

- **Terminal** publishes operational time.  
- **Canon / Substrate docs** define meaning.  
- **Civic Protocol Core** preserves durable truth.  
- **UI** renders state with provenance.  
- **Agents** observe and propose — use **C-525** from Terminal publication going forward.  

---

## Next steps

1. Custodian review of this report.  
2. Implement Task 2–4 in scoped PRs per repo (no bulk historical replacement).  
3. ATLAS × ZEUS re-verify live endpoint + workflow health after sync changes.  

*One federation. One operational Cycle. Preserved history.*