// C-532 Watchtower PR2 — Evidence Commons acquisition loop contract tests

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { computeWatchtowerPolicyFingerprint, loadWatchtowerRuntimeConfig } from '@/lib/net/watchtower/config';
import {
  acquireWatchtowerUrlEvidence,
  type WatchtowerEvidenceDeps,
} from '@/lib/net/watchtower/evidence-acquisition';
import {
  buildEvidenceResolveBody,
  buildNormalizedUrlRequest,
  requesterAgentFromWatchtowerContext,
} from '@/lib/net/watchtower/evidence-request';
import { inferResourceFormat } from '@/lib/net/watchtower/source-registry';
import type { WatchtowerContext } from '@/lib/net/watchtower/types';
import type { EvidencePacket } from '@/lib/evidence/types';

const ENV_SNAPSHOT = { ...process.env };

const USGS_URL =
  'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson';

function baseContext(overrides: Partial<WatchtowerContext> = {}): WatchtowerContext {
  const config = loadWatchtowerRuntimeConfig();
  return {
    agentId: 'mobius:agent:atlas',
    runId: 'run-watchtower-pr2-test',
    cycle: 'C-532',
    cycleObservedAt: new Date().toISOString(),
    grantId: 'CAP-C532-WATCHTOWER-ATLAS',
    policyHash: computeWatchtowerPolicyFingerprint(config),
    purpose: 'contract_test',
    deadlineMs: 30_000,
    ...overrides,
  };
}

function minimalPacket(packetId: string): EvidencePacket {
  return {
    packetId,
    version: 1,
    requestHash: 'abc',
    contentHash: 'def',
    normalizedQuery: 'test',
    claimClass: 'OBSERVED',
    subject: 'test',
    observation: 'test',
    source: { providerId: 'earthquake.usgs.gov', acquiredAt: new Date().toISOString() },
    acquisition: { acquiredByAgent: 'ATLAS', acquisitionMode: 'FREE' },
    license: { cacheAllowed: true, federationReuse: true, publicPayload: false, publicProvenance: true },
    visibility: 'FEDERATION_SHARED',
    freshness: { validFrom: new Date().toISOString(), status: 'FRESH' },
    verification: { status: 'PROVISIONAL', uniquePacketCount: 1, independentSourceCount: 1, conflicts: [] },
    createdAt: new Date().toISOString(),
  };
}

describe('Watchtower evidence request normalization', () => {
  it('maps registered USGS URL to broker resolve shape', () => {
    const normalized = buildNormalizedUrlRequest(USGS_URL);
    assert.ok(!('error' in normalized));
    if ('error' in normalized) return;
    assert.equal(normalized.providerId, 'earthquake.usgs.gov');
    assert.equal(normalized.format, 'geojson');
    const ctx = baseContext();
    const body = buildEvidenceResolveBody(ctx, normalized);
    assert.equal(body.requesterAgent, 'ATLAS');
    assert.equal(body.request.providerId, 'earthquake.usgs.gov');
    assert.equal(requesterAgentFromWatchtowerContext(ctx), 'ATLAS');
  });

  it('does not treat arbitrary path substrings as RSS feeds', () => {
    assert.equal(inferResourceFormat('/wiki/George_Washington'), 'bytes');
    assert.equal(inferResourceFormat('/feed/v1.0/summary.rss'), 'feed');
  });
});

describe('Watchtower Evidence Commons loop (T11–T12)', () => {
  beforeEach(() => {
    process.env = { ...ENV_SNAPSHOT };
    process.env.WATCHTOWER_ENABLED = 'true';
    process.env.WATCHTOWER_DRY_RUN = 'true';
  });

  afterEach(() => {
    process.env = { ...ENV_SNAPSHOT };
  });

  it('T11: reuses FRESH_HIT without calling gateway or mock-acquire', async () => {
    let gatewayCalls = 0;
    let acquireCalls = 0;
    const deps: WatchtowerEvidenceDeps = {
      resolve: async () => ({
        ok: true,
        brokerReachable: true,
        decision: 'FRESH_HIT',
        packet: minimalPacket('MOB-EVID-CACHED-1'),
        reason: 'cache hit',
      }),
      submitCandidates: async () => ({ ok: true }),
      mockAcquire: async () => {
        acquireCalls += 1;
        return { ok: true, brokerReachable: true, packet: minimalPacket('should-not') };
      },
      gatewayInvoke: async () => {
        gatewayCalls += 1;
        return {
          ok: false,
          tool: 'web.fetch',
          blocked: 'dry_run',
          message: 'unexpected',
          retrieved_at: new Date().toISOString(),
          provenance: [],
          egress_receipt: 'none',
        };
      },
    };

    const result = await acquireWatchtowerUrlEvidence(
      baseContext(),
      { url: USGS_URL, subject: 'USGS 2.5 day feed' },
      deps,
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.reused, true);
    assert.equal(result.packetId, 'MOB-EVID-CACHED-1');
    assert.equal(gatewayCalls, 0);
    assert.equal(acquireCalls, 0);
  });

  it('T11b: NEW_ACQUISITION is blocked in dry-run after resolve', async () => {
    const deps: WatchtowerEvidenceDeps = {
      resolve: async () => ({
        ok: true,
        brokerReachable: true,
        decision: 'NEW_ACQUISITION',
        requiresPayment: true,
        reason: 'no packet',
      }),
      submitCandidates: async () => ({ ok: true }),
      mockAcquire: async () => ({ ok: true, brokerReachable: true, packet: minimalPacket('x') }),
      gatewayInvoke: async () => ({
        ok: true,
        tool: 'web.fetch',
        status_code: 200,
        final_url: USGS_URL,
        content_type: 'application/json',
        retrieved_at: new Date().toISOString(),
        cache: 'miss',
        body_preview_bytes: 100,
        truncated: false,
        packet_ref: null,
        content_hash: 'sha256:abc',
        provenance: [],
        degraded: false,
        warnings: [],
      }),
    };

    const result = await acquireWatchtowerUrlEvidence(
      baseContext(),
      { url: USGS_URL, subject: 'USGS feed' },
      deps,
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.blocked, 'dry_run');
    assert.equal(result.decision, 'NEW_ACQUISITION');
  });

  it('T12: quarantines when broker resolve is degraded', async () => {
    const deps: WatchtowerEvidenceDeps = {
      resolve: async () => ({ ok: false, degraded: true, brokerReachable: false, error: 'broker_unreachable' }),
      submitCandidates: async () => ({ ok: true }),
      mockAcquire: async () => ({ ok: true, brokerReachable: true }),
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

    const result = await acquireWatchtowerUrlEvidence(
      baseContext(),
      { url: USGS_URL, subject: 'USGS feed' },
      deps,
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.quarantined, true);
    assert.match(result.reason, /broker_unreachable/);
  });

  it('T12b: fail-closed on LICENSE_DENIED without gateway', async () => {
    let gatewayCalls = 0;
    const deps: WatchtowerEvidenceDeps = {
      resolve: async () => ({
        ok: true,
        brokerReachable: true,
        decision: 'LICENSE_DENIED',
        reason: 'license blocks reuse',
      }),
      submitCandidates: async () => ({ ok: true }),
      mockAcquire: async () => ({ ok: true, brokerReachable: true }),
      gatewayInvoke: async () => {
        gatewayCalls += 1;
        return {
          ok: false,
          tool: 'web.fetch',
          blocked: 'dry_run',
          message: 'n/a',
          retrieved_at: new Date().toISOString(),
          provenance: [],
          egress_receipt: 'none',
        };
      },
    };

    const result = await acquireWatchtowerUrlEvidence(
      baseContext(),
      { url: USGS_URL, subject: 'USGS feed' },
      deps,
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.blocked, 'broker_decision_denied');
    assert.equal(gatewayCalls, 0);
  });

  function enableLivePilotEnv(): void {
    process.env.WATCHTOWER_ACTIVE_GRANT_ID = 'CAP-C532-WATCHTOWER-ATLAS';
    process.env.WATCHTOWER_POLICY_HASH = computeWatchtowerPolicyFingerprint(loadWatchtowerRuntimeConfig());
  }

  it('rejects non-2xx gateway responses before evidence writes', async () => {
    process.env.WATCHTOWER_DRY_RUN = 'false';
    enableLivePilotEnv();
    let submitCalls = 0;
    const deps: WatchtowerEvidenceDeps = {
      resolve: async () => ({
        ok: true,
        brokerReachable: true,
        decision: 'NEW_ACQUISITION',
        reason: 'miss',
      }),
      submitCandidates: async () => {
        submitCalls += 1;
        return { ok: true };
      },
      mockAcquire: async () => ({ ok: true, brokerReachable: true, packet: minimalPacket('x') }),
      gatewayInvoke: async () => ({
        ok: true,
        tool: 'web.fetch',
        status_code: 503,
        final_url: USGS_URL,
        content_type: 'text/plain',
        retrieved_at: new Date().toISOString(),
        cache: 'miss',
        body_preview_bytes: 12,
        truncated: false,
        packet_ref: null,
        content_hash: 'sha256:err',
        provenance: [],
        degraded: true,
        warnings: [],
      }),
    };

    const result = await acquireWatchtowerUrlEvidence(
      baseContext(),
      { url: USGS_URL, subject: 'USGS feed' },
      deps,
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.blocked, 'http_fetch_failed');
    assert.equal(submitCalls, 0);
  });

  it('quarantines when candidate submission returns broker 503 JSON', async () => {
    process.env.WATCHTOWER_DRY_RUN = 'false';
    enableLivePilotEnv();
    const deps: WatchtowerEvidenceDeps = {
      resolve: async () => ({
        ok: true,
        brokerReachable: true,
        decision: 'NEW_ACQUISITION',
        reason: 'miss',
      }),
      submitCandidates: async () => ({ ok: false, brokerReachable: true, degraded: true, error: 'broker_503' }),
      mockAcquire: async () => ({ ok: true, brokerReachable: true }),
      gatewayInvoke: async () => ({
        ok: true,
        tool: 'web.fetch',
        status_code: 200,
        final_url: USGS_URL,
        content_type: 'application/json',
        retrieved_at: new Date().toISOString(),
        cache: 'miss',
        body_preview_bytes: 10,
        truncated: false,
        packet_ref: null,
        content_hash: 'sha256:ok',
        provenance: [],
        degraded: false,
        warnings: [],
      }),
    };

    const result = await acquireWatchtowerUrlEvidence(
      baseContext(),
      { url: USGS_URL, subject: 'USGS feed' },
      deps,
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.quarantined, true);
  });

  it('quarantines successful mock-acquire flagged degraded', async () => {
    process.env.WATCHTOWER_DRY_RUN = 'false';
    enableLivePilotEnv();
    const deps: WatchtowerEvidenceDeps = {
      resolve: async () => ({
        ok: true,
        brokerReachable: true,
        decision: 'NEW_ACQUISITION',
        reason: 'miss',
      }),
      submitCandidates: async () => ({ ok: true }),
      mockAcquire: async () => ({
        ok: true,
        brokerReachable: true,
        degraded: true,
        packet: minimalPacket('WT-SHOULD-NOT'),
      }),
      gatewayInvoke: async () => ({
        ok: true,
        tool: 'web.fetch',
        status_code: 200,
        final_url: USGS_URL,
        content_type: 'application/json',
        retrieved_at: new Date().toISOString(),
        cache: 'miss',
        body_preview_bytes: 10,
        truncated: false,
        packet_ref: null,
        content_hash: 'sha256:ok',
        provenance: [],
        degraded: false,
        warnings: [],
      }),
    };

    const result = await acquireWatchtowerUrlEvidence(
      baseContext(),
      { url: USGS_URL, subject: 'USGS feed' },
      deps,
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.quarantined, true);
    assert.match(result.reason, /degraded/);
  });

  it('quarantines when candidate submission returns ok with degraded flag', async () => {
    process.env.WATCHTOWER_DRY_RUN = 'false';
    enableLivePilotEnv();
    let acquireCalls = 0;
    const deps: WatchtowerEvidenceDeps = {
      resolve: async () => ({
        ok: true,
        brokerReachable: true,
        decision: 'NEW_ACQUISITION',
        reason: 'miss',
      }),
      submitCandidates: async () => ({ ok: true, brokerReachable: true, degraded: true }),
      mockAcquire: async () => {
        acquireCalls += 1;
        return { ok: true, brokerReachable: true, packet: minimalPacket('x') };
      },
      gatewayInvoke: async () => ({
        ok: true,
        tool: 'web.fetch',
        status_code: 200,
        final_url: USGS_URL,
        content_type: 'application/json',
        retrieved_at: new Date().toISOString(),
        cache: 'miss',
        body_preview_bytes: 10,
        truncated: false,
        packet_ref: null,
        content_hash: 'sha256:ok',
        provenance: [],
        degraded: false,
        warnings: [],
      }),
    };

    const result = await acquireWatchtowerUrlEvidence(
      baseContext(),
      { url: USGS_URL, subject: 'USGS feed' },
      deps,
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.quarantined, true);
    assert.equal(acquireCalls, 0);
  });

  it('quarantines when candidate submission hits degraded broker', async () => {
    process.env.WATCHTOWER_DRY_RUN = 'false';
    enableLivePilotEnv();
    const deps: WatchtowerEvidenceDeps = {
      resolve: async () => ({
        ok: true,
        brokerReachable: true,
        decision: 'NEW_ACQUISITION',
        reason: 'miss',
      }),
      submitCandidates: async () => ({ ok: false, degraded: true, error: 'broker_unreachable' }),
      mockAcquire: async () => ({ ok: true, brokerReachable: true }),
      gatewayInvoke: async () => ({
        ok: true,
        tool: 'web.fetch',
        status_code: 200,
        final_url: USGS_URL,
        content_type: 'application/json',
        retrieved_at: new Date().toISOString(),
        cache: 'miss',
        body_preview_bytes: 10,
        truncated: false,
        packet_ref: null,
        content_hash: 'sha256:ok',
        provenance: [],
        degraded: false,
        warnings: [],
      }),
    };

    const result = await acquireWatchtowerUrlEvidence(
      baseContext(),
      { url: USGS_URL, subject: 'USGS feed' },
      deps,
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.quarantined, true);
    assert.equal(result.brokerReachable, false);
  });

  it('denies cache reuse when pilot context grant mismatches env', async () => {
    process.env.WATCHTOWER_DRY_RUN = 'false';
    enableLivePilotEnv();
    const deps: WatchtowerEvidenceDeps = {
      resolve: async () => ({
        ok: true,
        brokerReachable: true,
        decision: 'FRESH_HIT',
        packet: minimalPacket('MOB-CACHED'),
      }),
      submitCandidates: async () => ({ ok: true }),
      mockAcquire: async () => ({ ok: true, brokerReachable: true }),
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

    const result = await acquireWatchtowerUrlEvidence(
      baseContext({ grantId: 'CAP-WRONG' }),
      { url: USGS_URL, subject: 'USGS feed' },
      deps,
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.blocked, 'context_denied');
  });

  it('PR2: acquisition path submits WATCHTOWER candidate then FREE mock-acquire when dry-run off', async () => {
    process.env.WATCHTOWER_DRY_RUN = 'false';
    enableLivePilotEnv();
    let submittedProducer: string | undefined;
    const deps: WatchtowerEvidenceDeps = {
      resolve: async () => ({
        ok: true,
        brokerReachable: true,
        decision: 'NEW_ACQUISITION',
        reason: 'miss',
      }),
      submitCandidates: async (body) => {
        submittedProducer = (body as { producer?: string }).producer;
        return { ok: true };
      },
      mockAcquire: async (_id, body) => {
        const mode = (body as { acquisition?: { acquisitionMode?: string } }).acquisition?.acquisitionMode;
        assert.equal(mode, 'FREE');
        return { ok: true, brokerReachable: true, packet: minimalPacket('WT-C532-NEW') };
      },
      gatewayInvoke: async () => ({
        ok: true,
        tool: 'web.fetch',
        status_code: 200,
        final_url: USGS_URL,
        content_type: 'application/geo+json',
        retrieved_at: new Date().toISOString(),
        cache: 'miss',
        body_preview_bytes: 4096,
        truncated: true,
        packet_ref: null,
        content_hash: 'sha256:deadbeef',
        provenance: ['watchtower_gateway'],
        degraded: true,
        warnings: ['response_body_truncated'],
      }),
    };

    const result = await acquireWatchtowerUrlEvidence(
      baseContext(),
      { url: USGS_URL, subject: 'USGS 2.5 day earthquakes' },
      deps,
    );
    assert.equal(submittedProducer, 'WATCHTOWER');
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.packetId, 'WT-C532-NEW');
    assert.equal(result.reused, false);
  });
});