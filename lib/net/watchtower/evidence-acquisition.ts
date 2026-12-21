/**
 * PROJECT WATCHTOWER — Evidence Commons resolve → fetch → candidate → FREE acquire (PR 2).
 */

import { createHash } from 'node:crypto';
import { brokerMockAcquire, brokerResolve, brokerSubmitCandidates } from '@/lib/evidence/brokerClient';
import type { EvidenceCacheDecision, EvidencePacket } from '@/lib/evidence/types';
import { createInternetGateway } from '@/lib/net/public-retrieval';
import { loadWatchtowerRuntimeConfig, type WatchtowerRuntimeConfig } from '@/lib/net/watchtower/config';
import { assertLivePilotAuthorizationEnv, assertWatchtowerContext } from '@/lib/net/watchtower/context-guard';
import {
  buildEvidenceResolveBody,
  buildNormalizedUrlRequest,
  requesterAgentFromWatchtowerContext,
  type WatchtowerNormalizedUrlRequest,
} from '@/lib/net/watchtower/evidence-request';
import type { GatewayResult, WatchtowerContext } from '@/lib/net/watchtower/types';

const DERIVATIVE_PREVIEW_MAX = 2048;

export type WatchtowerEvidenceOutcome =
  | {
      ok: true;
      decision: EvidenceCacheDecision;
      packetId: string;
      reused: boolean;
      brokerReachable: true;
      reason?: string;
    }
  | {
      ok: false;
      brokerReachable: boolean;
      quarantined?: boolean;
      degraded?: boolean;
      blocked?:
        | 'watchtower_disabled'
        | 'url_policy_denied'
        | 'dry_run'
        | 'broker_decision_denied'
        | 'gateway_blocked'
        | 'context_denied'
        | 'http_fetch_failed';
      decision?: EvidenceCacheDecision;
      reason: string;
      error?: string;
    };

export type WatchtowerEvidenceDeps = {
  resolve: typeof brokerResolve;
  submitCandidates: typeof brokerSubmitCandidates;
  mockAcquire: typeof brokerMockAcquire;
  gatewayInvoke: (ctx: WatchtowerContext, url: string) => Promise<GatewayResult>;
};

function defaultGatewayInvoke(ctx: WatchtowerContext, url: string): Promise<GatewayResult> {
  const gateway = createInternetGateway();
  return gateway.invoke(ctx, 'web.fetch', { url });
}

function defaultDeps(): WatchtowerEvidenceDeps {
  return {
    resolve: brokerResolve,
    submitCandidates: brokerSubmitCandidates,
    mockAcquire: brokerMockAcquire,
    gatewayInvoke: defaultGatewayInvoke,
  };
}

function sha256Prefix(value: string, len = 12): string {
  return createHash('sha256').update(value, 'utf8').digest('hex').slice(0, len);
}

function buildLicenseSafePayload(gateway: Extract<GatewayResult, { ok: true }>) {
  return {
    acquisitionChannel: 'watchtower_gateway',
    contentHash: gateway.content_hash,
    contentType: gateway.content_type,
    finalUrl: gateway.final_url,
    statusCode: gateway.status_code,
    bytesRead: gateway.body_preview_bytes,
    truncated: gateway.truncated,
    /** Federation license keeps publicPayload false — store hash + metadata only in PR 2. */
    derivativePreview: null as string | null,
    derivativePreviewMaxBytes: DERIVATIVE_PREVIEW_MAX,
  };
}

function observationFromFetch(
  subject: string,
  gateway: Extract<GatewayResult, { ok: true }>,
): string {
  const dest = gateway.final_url ?? subject;
  return (
    `Registered public source fetch (${dest}) — ${gateway.body_preview_bytes} bytes read; ` +
    'verification remains PROVISIONAL (no auto-promote).'
  );
}

function candidateSubmission(
  ctx: WatchtowerContext,
  normalized: WatchtowerNormalizedUrlRequest,
  subject: string,
  observation: string,
  acquiredAt: string,
) {
  const requester = requesterAgentFromWatchtowerContext(ctx);
  return {
    producer: 'WATCHTOWER' as const,
    runId: ctx.runId,
    observations: [
      {
        subject,
        observation,
        claimClass: 'OBSERVED' as const,
        source: {
          providerId: normalized.providerId,
          sourceUrl: normalized.sourceUrl,
          acquiredAt,
          eventTime: null,
          reportingTime: null,
        },
      },
    ],
    inferences: [{ note: `watchtower_agent=${requester}; grant=${ctx.grantId}; cycle=${ctx.cycle}` }],
    recommendations: [],
    sources: [{ id: normalized.providerId, type: 'watchtower_registered_url' }],
  };
}

function mockAcquireBody(
  ctx: WatchtowerContext,
  normalized: WatchtowerNormalizedUrlRequest,
  subject: string,
  observation: string,
  payload: unknown,
  predecessorPacketId: string | null,
) {
  const acquiredAt = new Date().toISOString();
  const requester = requesterAgentFromWatchtowerContext(ctx);
  return {
    request: {
      providerId: normalized.providerId,
      resourceClass: normalized.resourceClass,
      query: normalized.query,
      parameters: normalized.parameters,
      format: normalized.format,
      locale: normalized.locale,
      jurisdiction: normalized.jurisdiction,
    },
    acquiredByAgent: requester,
    subject,
    observation,
    source: {
      providerId: normalized.providerId,
      sourceUrl: normalized.sourceUrl,
      acquiredAt,
      eventTime: null,
      reportingTime: null,
    },
    payload,
    acquisition: {
      acquiredByAgent: requester,
      acquisitionMode: 'FREE' as const,
      price: null,
      paymentReference: null,
    },
    ttlHours: 24,
    predecessorPacketId,
  };
}

function reusedPacketId(packet: EvidencePacket | undefined): string | null {
  return packet?.packetId?.trim() ? packet.packetId : null;
}

function isSuccessfulHttpStatus(statusCode: number | null): boolean {
  return statusCode != null && statusCode >= 200 && statusCode < 300;
}

function brokerUnreachableOutcome(
  step: string,
  result: { ok: boolean; degraded?: boolean; brokerReachable?: boolean; error?: string },
  extras: { decision?: EvidenceCacheDecision } = {},
): WatchtowerEvidenceOutcome {
  const quarantined = Boolean(result.degraded) || result.brokerReachable === false;
  const brokerReachable =
    result.brokerReachable !== undefined ? result.brokerReachable : !Boolean(result.degraded);
  return {
    ok: false,
    brokerReachable,
    quarantined,
    degraded: result.degraded ?? quarantined,
    reason: result.error ?? step,
    error: result.error,
    ...extras,
  };
}

function assertAcquisitionContext(
  ctx: WatchtowerContext,
  config: WatchtowerRuntimeConfig,
): WatchtowerEvidenceOutcome | null {
  const envAuth = assertLivePilotAuthorizationEnv(config);
  if (!envAuth.ok) {
    return {
      ok: false,
      brokerReachable: false,
      blocked: 'context_denied',
      reason: envAuth.message,
      error: envAuth.blocked,
    };
  }
  const guard = assertWatchtowerContext(ctx, config);
  if (!guard.ok) {
    return {
      ok: false,
      brokerReachable: false,
      blocked: 'context_denied',
      reason: guard.message,
      error: guard.blocked,
    };
  }
  return null;
}

async function acquireFreshFromGateway(
  ctx: WatchtowerContext,
  deps: WatchtowerEvidenceDeps,
  normalized: WatchtowerNormalizedUrlRequest,
  input: { url: string; subject: string; observationHint?: string },
  decision: EvidenceCacheDecision,
  predecessor: EvidencePacket | undefined,
): Promise<WatchtowerEvidenceOutcome> {
  const config = loadWatchtowerRuntimeConfig();
  if (config.dryRun) {
    return {
      ok: false,
      brokerReachable: true,
      blocked: 'dry_run',
      decision,
      reason: 'Watchtower dry-run: resolve permitted; acquisition writes and gateway fetch are blocked.',
    };
  }

  const gateway = await deps.gatewayInvoke(ctx, input.url);
  if (!gateway.ok) {
    return {
      ok: false,
      brokerReachable: true,
      blocked: 'gateway_blocked',
      decision,
      reason: gateway.message,
      error: gateway.error_code ?? gateway.blocked,
    };
  }

  if (!isSuccessfulHttpStatus(gateway.status_code)) {
    return {
      ok: false,
      brokerReachable: true,
      blocked: 'http_fetch_failed',
      decision,
      reason: `Source returned HTTP ${gateway.status_code ?? 'unknown'}; evidence not recorded.`,
      error: `http_${gateway.status_code ?? 'unknown'}`,
    };
  }

  const observation =
    input.observationHint?.trim() ||
    observationFromFetch(input.subject, gateway);
  const payload = buildLicenseSafePayload(gateway);

  const candidate = candidateSubmission(ctx, normalized, input.subject, observation, gateway.retrieved_at);
  const candidateResult = await deps.submitCandidates(candidate);
  if (!candidateResult.ok || candidateResult.degraded) {
    return brokerUnreachableOutcome(
      candidateResult.degraded ? 'candidate_submission_degraded' : 'candidate_submission_failed',
      { ok: false, ...candidateResult },
      { decision },
    );
  }

  const requestHashSeed = JSON.stringify(normalized);
  const preferredPacketId = `WT-C532-${sha256Prefix(requestHashSeed)}`;
  const acquireBody = mockAcquireBody(
    ctx,
    normalized,
    input.subject,
    observation,
    payload,
    predecessor?.packetId ?? null,
  );

  const acquired = await deps.mockAcquire(preferredPacketId, acquireBody);
  const acquireQuarantined = Boolean(acquired.degraded) || acquired.brokerReachable === false;
  if (acquireQuarantined || !acquired.ok || !acquired.packet?.packetId) {
    return {
      ok: false,
      brokerReachable:
        acquired.brokerReachable !== undefined ? acquired.brokerReachable : !acquireQuarantined,
      quarantined: acquireQuarantined,
      degraded: acquired.degraded ?? acquireQuarantined,
      decision,
      reason: acquired.error ?? (acquireQuarantined ? 'mock_acquire_degraded' : 'mock_acquire_failed'),
      error: acquired.error,
    };
  }

  return {
    ok: true,
    decision,
    packetId: acquired.packet.packetId,
    reused: false,
    brokerReachable: true,
    reason: decision === 'REVALIDATE' ? 'Revalidated via Watchtower FREE acquisition.' : 'New acquisition via Watchtower.',
  };
}

/**
 * Resolve broker cache first; on miss/stale refresh use gateway fetch and FREE mock-acquire.
 * Does not auto-promote packets or bypass license gates.
 */
export async function acquireWatchtowerUrlEvidence(
  ctx: WatchtowerContext,
  input: {
    url: string;
    subject: string;
    observationHint?: string;
    historicalOnly?: boolean;
    purpose?: string;
  },
  deps: WatchtowerEvidenceDeps = defaultDeps(),
): Promise<WatchtowerEvidenceOutcome> {
  const config = loadWatchtowerRuntimeConfig();
  if (!config.enabled) {
    return {
      ok: false,
      brokerReachable: false,
      degraded: true,
      blocked: 'watchtower_disabled',
      reason: 'Watchtower is disabled (WATCHTOWER_ENABLED=false).',
    };
  }

  const contextDenied = assertAcquisitionContext(ctx, config);
  if (contextDenied) {
    return contextDenied;
  }

  const normalized = buildNormalizedUrlRequest(input.url);
  if ('error' in normalized) {
    return {
      ok: false,
      brokerReachable: false,
      blocked: 'url_policy_denied',
      reason: normalized.error,
    };
  }
  const request = normalized as WatchtowerNormalizedUrlRequest;

  const resolveBody = buildEvidenceResolveBody(ctx, request, {
    historicalOnly: input.historicalOnly,
    purpose: input.purpose,
  });
  const resolved = await deps.resolve(resolveBody);

  if (!resolved.ok || resolved.degraded) {
    return {
      ok: false,
      brokerReachable: Boolean(resolved.brokerReachable),
      quarantined: true,
      degraded: resolved.degraded,
      reason: resolved.error ?? 'broker_resolve_failed',
      error: resolved.error,
    };
  }

  const decision = resolved.decision;
  if (!decision) {
    return {
      ok: false,
      brokerReachable: true,
      reason: 'broker_resolve_missing_decision',
    };
  }

  if (decision === 'FRESH_HIT' || decision === 'STALE_ALLOWED') {
    const packetId = reusedPacketId(resolved.packet);
    if (!packetId) {
      return {
        ok: false,
        brokerReachable: true,
        decision,
        reason: 'broker_reuse_missing_packet_metadata',
      };
    }
    return {
      ok: true,
      decision,
      packetId,
      reused: true,
      brokerReachable: true,
      reason: resolved.reason,
    };
  }

  if (decision === 'LICENSE_DENIED' || decision === 'INDEPENDENT_SOURCE_REQUIRED') {
    return {
      ok: false,
      brokerReachable: true,
      blocked: 'broker_decision_denied',
      decision,
      reason: resolved.reason ?? decision,
    };
  }

  if (decision === 'NEW_ACQUISITION' || decision === 'REVALIDATE') {
    return acquireFreshFromGateway(ctx, deps, request, input, decision, resolved.packet);
  }

  const _exhaustive: never = decision;
  return {
    ok: false,
    brokerReachable: true,
    decision: _exhaustive,
    reason: 'Unhandled broker decision.',
  };
}