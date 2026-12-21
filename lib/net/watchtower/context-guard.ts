import type { WatchtowerContext } from './types';
import { loadWatchtowerRuntimeConfig, computeWatchtowerPolicyFingerprint, type WatchtowerRuntimeConfig } from './config';
import { configuredActiveGrantId, isGrantIdAllowlisted } from './grant-registry';

export type ContextGuardResult =
  | { ok: true }
  | { ok: false; blocked: 'grant_invalid' | 'policy_hash_mismatch' | 'deadline_exceeded'; message: string };

export function assertWatchtowerContext(
  ctx: WatchtowerContext,
  config: WatchtowerRuntimeConfig,
  nowMs: number = Date.now(),
): ContextGuardResult {
  if (!ctx.agentId?.trim() || !ctx.runId?.trim() || !ctx.cycle?.trim()) {
    return { ok: false, blocked: 'grant_invalid', message: 'Missing agent, run, or cycle.' };
  }
  if (config.enabled && !config.dryRun) {
    const activeGrant = configuredActiveGrantId();
    if (!activeGrant) {
      return {
        ok: false,
        blocked: 'grant_invalid',
        message: 'WATCHTOWER_ACTIVE_GRANT_ID is not configured; pilot grants cannot authorize I/O.',
      };
    }
    if (!ctx.grantId?.trim()) {
      return { ok: false, blocked: 'grant_invalid', message: 'Missing grantId.' };
    }
    if (ctx.grantId !== activeGrant) {
      return { ok: false, blocked: 'grant_invalid', message: 'Grant id does not match WATCHTOWER_ACTIVE_GRANT_ID.' };
    }
    if (!isGrantIdAllowlisted(ctx.grantId)) {
      return { ok: false, blocked: 'grant_invalid', message: 'Grant id is not on the allowlisted pilot capability set.' };
    }
    if (!process.env.WATCHTOWER_POLICY_HASH?.trim()) {
      return {
        ok: false,
        blocked: 'policy_hash_mismatch',
        message: 'WATCHTOWER_POLICY_HASH must be set before live Watchtower I/O.',
      };
    }
  } else if (!ctx.grantId?.trim()) {
    return { ok: false, blocked: 'grant_invalid', message: 'Missing grantId.' };
  }

  const expectedHash = config.policyHash ?? computeWatchtowerPolicyFingerprint(config);
  if (ctx.policyHash !== expectedHash) {
    if (config.onUnknownPolicy === 'deny') {
      return { ok: false, blocked: 'policy_hash_mismatch', message: 'Policy hash does not match runtime fingerprint.' };
    }
  }

  const observedAt = Date.parse(ctx.cycleObservedAt);
  if (!Number.isFinite(observedAt)) {
    return { ok: false, blocked: 'grant_invalid', message: 'cycleObservedAt is not a valid ISO timestamp.' };
  }

  if (ctx.deadlineMs <= 0 || ctx.deadlineMs > 60_000) {
    return { ok: false, blocked: 'grant_invalid', message: 'deadlineMs out of allowed bounds.' };
  }

  if (nowMs - observedAt > ctx.deadlineMs) {
    return { ok: false, blocked: 'deadline_exceeded', message: 'Watchtower context expired before invoke.' };
  }

  return { ok: true };
}

export function assertLivePilotAuthorizationEnv(config = loadWatchtowerRuntimeConfig()): ContextGuardResult {
  if (!config.enabled || config.dryRun) return { ok: true };
  const fakeCtx: WatchtowerContext = {
    agentId: 'mobius:agent:system',
    runId: 'env-check',
    cycle: 'C-532',
    cycleObservedAt: new Date().toISOString(),
    grantId: configuredActiveGrantId() ?? '',
    policyHash: process.env.WATCHTOWER_POLICY_HASH?.trim() ?? '',
    purpose: 'env_check',
    deadlineMs: 30_000,
  };
  return assertWatchtowerContext(fakeCtx, config);
}