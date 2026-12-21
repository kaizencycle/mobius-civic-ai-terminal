/**
 * Watchtower due-observation lane inside existing /api/cron/swarm (PR 3).
 */

import { loadWatchtowerRuntimeConfig } from '@/lib/net/watchtower/config';
import { WATCHTOWER_DUE_OBSERVATIONS } from '@/lib/net/watchtower/due-observations';
import {
  acquireWatchtowerUrlEvidence,
  type WatchtowerEvidenceDeps,
  type WatchtowerEvidenceOutcome,
} from '@/lib/net/watchtower/evidence-acquisition';
import { isWatchtowerPilotAgentSlug, buildWatchtowerContextForSwarmAgent } from '@/lib/net/watchtower/swarm-context';

export type WatchtowerDueLaneItemResult = {
  observationId: string;
  agentSlug: string;
  outcome: WatchtowerEvidenceOutcome;
};

export type WatchtowerDueLaneResult = {
  skipped: boolean;
  reason?: string;
  dryRun: boolean;
  processed: number;
  items: WatchtowerDueLaneItemResult[];
};

export async function runWatchtowerSwarmDueLane(
  input: {
    cycle: string;
    swarmRunId: string;
    activatedAgentSlugs: string[];
  },
  deps?: WatchtowerEvidenceDeps,
): Promise<WatchtowerDueLaneResult> {
  const config = loadWatchtowerRuntimeConfig();
  if (!config.enabled) {
    return { skipped: true, reason: 'watchtower_disabled', dryRun: config.dryRun, processed: 0, items: [] };
  }

  const activePilot = new Set(
    input.activatedAgentSlugs.map((s) => s.toUpperCase()).filter((s) => isWatchtowerPilotAgentSlug(s)),
  );

  const items: WatchtowerDueLaneItemResult[] = [];

  for (const obs of WATCHTOWER_DUE_OBSERVATIONS) {
    if (!activePilot.has(obs.agentSlug)) {
      continue;
    }

    const built = buildWatchtowerContextForSwarmAgent({
      agentSlug: obs.agentSlug,
      cycle: input.cycle,
      runId: `${input.swarmRunId}:${obs.id}`,
      purpose: `swarm_due_observation:${obs.id}`,
    });
    if (!built.ok) {
      items.push({
        observationId: obs.id,
        agentSlug: obs.agentSlug,
        outcome: {
          ok: false,
          brokerReachable: false,
          reason: built.reason,
        },
      });
      continue;
    }

    const outcome = await acquireWatchtowerUrlEvidence(
      built.ctx,
      {
        url: obs.url,
        subject: obs.subject,
        purpose: `swarm_due_observation:${obs.id}`,
      },
      deps,
    );
    items.push({ observationId: obs.id, agentSlug: obs.agentSlug, outcome });
  }

  return {
    skipped: false,
    dryRun: config.dryRun,
    processed: items.length,
    items,
  };
}