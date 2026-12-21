/**
 * Build WatchtowerContext for swarm / due-observation lanes (internal only).
 */

import { computeWatchtowerPolicyFingerprint, loadWatchtowerRuntimeConfig } from '@/lib/net/watchtower/config';
import { expectedGrantIdForAgentSlug, WATCHTOWER_PILOT_AGENT_SLUGS } from '@/lib/net/watchtower/grant-registry';
import type { WatchtowerContext } from '@/lib/net/watchtower/types';

export function isWatchtowerPilotAgentSlug(slug: string): boolean {
  return (WATCHTOWER_PILOT_AGENT_SLUGS as readonly string[]).includes(slug.toUpperCase());
}

export function buildWatchtowerContextForSwarmAgent(input: {
  agentSlug: string;
  cycle: string;
  runId: string;
  purpose: string;
  deadlineMs?: number;
}): { ok: true; ctx: WatchtowerContext } | { ok: false; reason: string } {
  const slug = input.agentSlug.trim().toUpperCase();
  if (!isWatchtowerPilotAgentSlug(slug)) {
    return { ok: false, reason: 'agent_not_in_watchtower_pilot_set' };
  }
  const grantId = expectedGrantIdForAgentSlug(slug);
  if (!grantId) {
    return { ok: false, reason: 'missing_pilot_grant_mapping' };
  }
  const config = loadWatchtowerRuntimeConfig();
  const ctx: WatchtowerContext = {
    agentId: `mobius:agent:${slug.toLowerCase()}`,
    runId: input.runId,
    cycle: input.cycle,
    cycleObservedAt: new Date().toISOString(),
    grantId,
    policyHash: computeWatchtowerPolicyFingerprint(config),
    purpose: input.purpose,
    deadlineMs: input.deadlineMs ?? 30_000,
  };
  return { ok: true, ctx };
}