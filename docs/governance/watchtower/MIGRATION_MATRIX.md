# Watchtower Phase I — migration matrix

Maps handoff reuse rows to PRs. **No production behavior change** until flags and grants are explicitly activated.

| Handoff row | PR | Action |
|-------------|-----|--------|
| vercel.json crons | 0 | Document only — no schedule edits |
| swarm/route.ts | 3 | Tool loop + due observation lane |
| activation.ts | 3 | Pilot agents ATLAS, ZEUS, HERMES, ECHO only when enabled |
| sweep / signals | 1–2 | Shared `public-retrieval-transport` where safe |
| echo ingest | 2 | Dedup via broker resolve; no duplicate query per agent |
| sourceAuditor | 1 | No refactor — legacy integrity cron path unchanged when Watchtower off |
| egress inventory | 1 | Gateway calls `recordEgress` with deny receipts |
| badge protocol | 0, 3 | Proposed read grants; validate per run |
| budget.ts | 4 | Reserve/settle + experiment counters |
| evidence broker | 2 | resolve → acquire → candidate |
| promote / CPC | 2–3 | Block auto-promote from Watchtower |
| MCP terminal | 3 | Internal dispatcher only |
| Shell / CPC cron | 0 | No changes in Phase I PR 0–1 |

## PR sequence dependency

```
PR0 (audit, intent, threat model)
  → PR1 (gateway transport + policy, flags default off)
  → PR2 (Evidence Commons wiring)
  → PR3 (swarm tool registry + due logic)
  → PR4 (budget, observability, launch gates)
```