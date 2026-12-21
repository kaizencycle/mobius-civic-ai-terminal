import type { WatchtowerContext } from './types';
import { computeWatchtowerPolicyFingerprint, type WatchtowerRuntimeConfig } from './config';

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
  if (!ctx.grantId?.trim()) {
    return { ok: false, blocked: 'grant_invalid', message: 'Missing grantId.' };
  }
  const activeGrant = process.env.WATCHTOWER_ACTIVE_GRANT_ID?.trim();
  if (activeGrant && ctx.grantId !== activeGrant) {
    return { ok: false, blocked: 'grant_invalid', message: 'Grant id does not match active pilot grant.' };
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