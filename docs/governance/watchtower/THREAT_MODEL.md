# PROJECT WATCHTOWER — Phase I threat model (PR 0)

**Scope:** Bounded public internet retrieval inside authenticated Terminal cron, Phase I pilot.  
**Out of scope:** Execution grants, ledger writes, paid search, new schedulers.

---

## 1. Assets

- Custodian credentials and service tokens (env, KV)
- Internal canon, prompts, and operator context
- Evidence Commons integrity and license posture
- Legacy cron availability (GI sweep, ECHO, seal, promote, heartbeat)
- Operator trust (freshness, degradation honesty)

---

## 2. Adversaries and goals

| Threat | Goal |
|--------|------|
| SSRF / egress abuse | Reach cloud metadata, internal networks, or non-public IPs via agent tools |
| Prompt / content injection | Alter grant, policy, tool list, or destinations via fetched HTML/JSON |
| Tool injection | Bypass dispatcher with arbitrary URLs, headers, or methods |
| Auth spoofing | Run gateway as another agent or without badge/grant |
| Budget exhaustion | Drain inference or egress quota via retries or storms |
| Evidence laundering | Promote unreviewed web text to facts, GI, or CPC |
| Authority drift | Imply `execution_authorized` or seal eligibility from observations |

---

## 3. Current gaps (pre–PR 1 baseline)

1. **`sourceAuditor.ts`** allows `http:` and hostname-regex private blocking only — no DNS resolution pinning, no IPv6 mapped checks, no HTTPS-only, redirect limit 3 vs pilot 2.
2. **Global NET_EGRESS** observes but does not block disallowed destinations.
3. **Swarm** has no tool loop — models cannot call curated retrieval yet (good for isolation, must stay bounded when added).
4. **Budget module** increments after use — not atomic reserve/settle (PR 4).
5. **Vercel/serverless** cannot guarantee connect-time IP pinning without a dedicated egress proxy — Phase I **freeform fetch** must stay tied to reviewed registry endpoints; arbitrary URL fetch fails closed when pinning unavailable.

---

## 4. Controls (PR 1+ mapping)

| Control | Implementation target |
|---------|------------------------|
| Kill switch / expiry | `watchtower.enabled`, grant expiry, policy hash match |
| Pre-I/O policy | `InternetGateway.invoke` before any socket |
| HTTPS :443 only | `url-policy.ts` |
| Host/IP deny lists | `url-policy.ts` (+ no literal IPs in Phase I freeform) |
| Redirect revalidation | shared transport, max 2 |
| Body/time bounds | transport streaming cap, `deadlineMs` |
| No credential forward | strip cookies/auth on outbound gateway fetch |
| Context from runtime only | `WatchtowerContext` not from model args |
| Evidence ≠ fact | broker candidate status OBSERVED; no promote hook |
| Regression | contract tests T01–T07 in `publicRetrieval.test.ts` |

---

## 5. Residual risk (explicit)

- **DNS rebinding** on shared serverless fetch without pinned dispatcher remains a platform limitation; mitigation is registry-only destinations and disabling arbitrary fetch.
- **Source availability / ToS changes** for free APIs — operational, not cryptographic.
- **Model hallucination** of citations — mitigated by packet refs and metadata-only search tools in Phase I.

---

## 6. Review gates

- ATLAS: provenance and transport completeness  
- ZEUS: adversarial SSRF and injection cases in tests  
- EVE / AUREA: civic policy on sources (people profiling, welfare claims)  
- Human: activation of grants and pilot window  

*Threat model version: PR 0 — 2026-12-21*