// C-532 Watchtower PR3 — swarm due lane contracts

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runWatchtowerSwarmDueLane } from '@/lib/net/watchtower/swarm-due-lane';
import type { WatchtowerEvidenceDeps } from '@/lib/net/watchtower/evidence-acquisition';
import type { EvidencePacket } from '@/lib/evidence/types';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENV_SNAPSHOT = { ...process.env };

function readRepoFile(rel: string): string {
  return readFileSync(join(repoRoot, rel), 'utf8');
}

function minimalPacket(packetId: string): EvidencePacket {
  return {
    packetId,
    version: 1,
    requestHash: 'a',
    contentHash: 'b',
    normalizedQuery: 'q',
    claimClass: 'OBSERVED',
    subject: 's',
    observation: 'o',
    source: { providerId: 'p', acquiredAt: new Date().toISOString() },
    acquisition: { acquiredByAgent: 'ATLAS', acquisitionMode: 'FREE' },
    license: { cacheAllowed: true, federationReuse: true, publicPayload: false, publicProvenance: true },
    visibility: 'FEDERATION_SHARED',
    freshness: { validFrom: new Date().toISOString(), status: 'FRESH' },
    verification: { status: 'PROVISIONAL', uniquePacketCount: 1, independentSourceCount: 1, conflicts: [] },
    createdAt: new Date().toISOString(),
  };
}

describe('Watchtower swarm due lane wiring (PR3)', () => {
  it('swarm route imports due lane without new cron', () => {
    const src = readRepoFile('app/api/cron/swarm/route.ts');
    assert.match(src, /runWatchtowerSwarmDueLane/);
    assert.match(src, /watchtowerDue/);
    assert.doesNotMatch(src, /createInternetGateway/);
  });

  it('skips due lane when watchtower disabled', async () => {
    process.env = { ...ENV_SNAPSHOT, WATCHTOWER_ENABLED: 'false' };
    const result = await runWatchtowerSwarmDueLane({
      cycle: 'C-532',
      swarmRunId: 'swarm-test',
      activatedAgentSlugs: ['ATLAS'],
    });
    assert.equal(result.skipped, true);
    assert.equal(result.processed, 0);
  });

  beforeEach(() => {
    process.env = { ...ENV_SNAPSHOT };
  });

  afterEach(() => {
    process.env = { ...ENV_SNAPSHOT };
  });

  it('does not run ATLAS due observation when ATLAS was not activated', async () => {
    process.env.WATCHTOWER_ENABLED = 'true';
    process.env.WATCHTOWER_DRY_RUN = 'true';
    const lane = await runWatchtowerSwarmDueLane({
      cycle: 'C-532',
      swarmRunId: 'swarm-test',
      activatedAgentSlugs: ['HERMES'],
    });
    assert.equal(lane.processed, 0);
  });

  it('invokes acquisition for ATLAS due observation when ATLAS activated (dry-run blocked)', async () => {
    process.env.WATCHTOWER_ENABLED = 'true';
    process.env.WATCHTOWER_DRY_RUN = 'true';
    let resolveCalls = 0;
    const deps: WatchtowerEvidenceDeps = {
      resolve: async () => {
        resolveCalls += 1;
        return {
          ok: true,
          brokerReachable: true,
          decision: 'NEW_ACQUISITION',
          reason: 'miss',
        };
      },
      submitCandidates: async () => ({ ok: true }),
      mockAcquire: async () => ({ ok: true, brokerReachable: true, packet: minimalPacket('x') }),
      gatewayInvoke: async () => ({
        ok: false,
        tool: 'web.fetch',
        blocked: 'dry_run',
        message: 'n/a',
        retrieved_at: new Date().toISOString(),
        provenance: [],
        egress_receipt: 'none',
      }),
    };

    const lane = await runWatchtowerSwarmDueLane(
      {
        cycle: 'C-532',
        swarmRunId: 'swarm-test',
        activatedAgentSlugs: ['ATLAS'],
      },
      deps,
    );
    assert.equal(lane.processed, 1);
    assert.equal(resolveCalls, 1);
    const outcome = lane.items[0]?.outcome;
    assert.equal(outcome?.ok, false);
    if (outcome?.ok) return;
    assert.equal(outcome.blocked, 'dry_run');
  });
});