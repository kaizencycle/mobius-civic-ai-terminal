import type { WatchtowerContext } from './types';
import { loadWatchtowerRuntimeConfig, computeWatchtowerPolicyFingerprint, type WatchtowerRuntimeConfig } from './config';
import {
  assertAgentGrantBinding,
  configuredActiveGrantId,
  isGrantIdAllowlisted,
} from './grant-registry';

export type ContextGuardResult =
  | { ok: true }
  | { ok: false; blocked: 'grant_invalid' | 'policy_hash_mismatch' | 'deadline_exceeded'; message: string };

function assertPolicyFingerprintBinding(
  ctx: WatchtowerContext,
  config: WatchtowerRuntimeConfig,
  livePilot: boolean,
): ContextGuardResult | null {
  const runtimeFingerprint = computeWatchtowerPolicyFingerprint(config);

  if (livePilot) {
    const published = process.env.WATCHTOWER_POLICY_HASH?.trim();
    if (!published) {
      return {
        ok: false,
        blocked: 'policy_hash_mismatch',
        message: 'WATCHTOWER_POLICY_HASH must be set before live Watchtower I/O.',
      };
    }
    if (published !== runtimeFingerprint) {
      return {
        ok: false,
        blocked: 'policy_hash_mismatch',
        message:
          'WATCHTOWER_POLICY_HASH must equal the computed runtime transport fingerprint (env cannot override policy).',
      };
    }
  }

  if (ctx.policyHash !== runtimeFingerprint) {
    if (config.onUnknownPolicy === 'deny') {
      return {
        ok: false,
        blocked: 'policy_hash_mismatch',
        message: 'Policy hash does not match computed runtime transport fingerprint.',
      };
    }
  }

  return null;
}

export function assertWatchtowerContext(
  ctx: WatchtowerContext,
  config: WatchtowerRuntimeConfig,
  nowMs: number = Date.now(),
): ContextGuardResult {
  if (!ctx.agentId?.trim() || !ctx.runId?.trim() || !ctx.cycle?.trim()) {
    return { ok: false, blocked: 'grant_invalid', message: 'Missing agent, run, or cycle.' };
  }

  const livePilot = config.enabled && !config.dryRun;

  if (livePilot) {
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
    const agentBinding = assertAgentGrantBinding(ctx);
    if (!agentBinding.ok) {
      return { ok: false, blocked: 'grant_invalid', message: agentBinding.message };
    }
    if (!isGrantIdAllowlisted(ctx.grantId)) {
      return { ok: false, blocked: 'grant_invalid', message: 'Grant id is not on the allowlisted pilot capability set.' };
    }
  } else if (!ctx.grantId?.trim()) {
    return { ok: false, blocked: 'grant_invalid', message: 'Missing grantId.' };
  } else if (config.enabled) {
    const agentBinding = assertAgentGrantBinding(ctx);
    if (!agentBinding.ok) {
      return { ok: false, blocked: 'grant_invalid', message: agentBinding.message };
    }
  }

  const policyError = assertPolicyFingerprintBinding(ctx, config, livePilot);
  if (policyError) {
    return policyError;
  }

  const observedAt = Date.parse(ctx.cycleObservedAt);
  if (!Number.isFinite(observedAt)) {
    return { ok: false, blocked: 'grant_invalid', message: 'cycleObservedAt is not a valid ISO timestamp.' };
  }

  if (ctx.deadlineMs <= 0 || ctx.deadlineMs > 60_000) {
    return { ok: false, blocked: 'grant_invalid', message: 'deadlineMs out of allowed bounds.' };
  }

  if (nowMs < observedAt) {
    return { ok: false, blocked: 'grant_invalid', message: 'cycleObservedAt must not be in the future.' };
  }

  if (nowMs - observedAt > ctx.deadlineMs) {
    return { ok: false, blocked: 'deadline_exceeded', message: 'Watchtower context expired before invoke.' };
  }

  return { ok: true };
}

export function assertLivePilotAuthorizationEnv(config = loadWatchtowerRuntimeConfig()): ContextGuardResult {
  if (!config.enabled || config.dryRun) return { ok: true };

  const activeGrant = configuredActiveGrantId();
  if (!activeGrant) {
    return {
      ok: false,
      blocked: 'grant_invalid',
      message: 'WATCHTOWER_ACTIVE_GRANT_ID is not configured; pilot grants cannot authorize I/O.',
    };
  }
  if (!isGrantIdAllowlisted(activeGrant)) {
    return { ok: false, blocked: 'grant_invalid', message: 'WATCHTOWER_ACTIVE_GRANT_ID is not allowlisted.' };
  }

  const runtimeFingerprint = computeWatchtowerPolicyFingerprint(config);
  const published = process.env.WATCHTOWER_POLICY_HASH?.trim();
  if (!published) {
    return {
      ok: false,
      blocked: 'policy_hash_mismatch',
      message: 'WATCHTOWER_POLICY_HASH must be set before live Watchtower I/O.',
    };
  }
  if (published !== runtimeFingerprint) {
    return {
      ok: false,
      blocked: 'policy_hash_mismatch',
      message:
        'WATCHTOWER_POLICY_HASH must equal the computed runtime transport fingerprint (env cannot override policy).',
    };
  }

  return { ok: true };
}