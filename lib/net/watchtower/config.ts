/**
 * Watchtower pilot flags — default off / dry-run (no external I/O).
 */

import { createHash } from 'node:crypto';

export type WatchtowerRuntimeConfig = {
  enabled: boolean;
  dryRun: boolean;
  experimentId: string | null;
  policyHash: string | null;
  maxBodyBytes: number;
  maxRedirects: number;
  maxRequestMs: number;
  onUnknownPolicy: 'deny' | 'allow';
};

const FALSEY = new Set(['0', 'false', 'no', 'off', '']);

function envBool(name: string, defaultValue: boolean): boolean {
  const raw = process.env[name];
  if (raw == null || raw === '') return defaultValue;
  return !FALSEY.has(raw.trim().toLowerCase());
}

function envInt(name: string, defaultValue: number): number {
  const raw = process.env[name];
  if (raw == null || raw === '') return defaultValue;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : defaultValue;
}

/** Conservative defaults from C-532 handoff — inactive until explicitly enabled. */
export function loadWatchtowerRuntimeConfig(): WatchtowerRuntimeConfig {
  return {
    enabled: envBool('WATCHTOWER_ENABLED', false),
    dryRun: envBool('WATCHTOWER_DRY_RUN', true),
    experimentId: process.env.WATCHTOWER_EXPERIMENT_ID?.trim() || null,
    policyHash: process.env.WATCHTOWER_POLICY_HASH?.trim() || null,
    maxBodyBytes: envInt('WATCHTOWER_MAX_BODY_BYTES', 120_000),
    maxRedirects: envInt('WATCHTOWER_MAX_REDIRECTS', 2),
    maxRequestMs: envInt('WATCHTOWER_MAX_REQUEST_MS', 8_000),
    onUnknownPolicy: envBool('WATCHTOWER_ON_UNKNOWN_POLICY_DENY', true) ? 'deny' : 'allow',
  };
}

/** Stable hash of effective transport policy for grant binding (excluding secrets). */
export function computeWatchtowerPolicyFingerprint(config: WatchtowerRuntimeConfig): string {
  const payload = JSON.stringify({
    maxBodyBytes: config.maxBodyBytes,
    maxRedirects: config.maxRedirects,
    maxRequestMs: config.maxRequestMs,
    source_mode: 'registered_free_public_only',
    https_only: true,
    arbitrary_fetch: false,
  });
  return `sha256:${createHash('sha256').update(payload).digest('hex')}`;
}