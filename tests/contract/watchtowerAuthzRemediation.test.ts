// C-532 P0 — runtime authorization binding (post-merge remediation)

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { computeWatchtowerPolicyFingerprint, loadWatchtowerRuntimeConfig } from '@/lib/net/watchtower/config';
import { assertLivePilotAuthorizationEnv, assertWatchtowerContext } from '@/lib/net/watchtower/context-guard';
import type { WatchtowerContext } from '@/lib/net/watchtower/types';

const ENV_SNAPSHOT = { ...process.env };

function atlasContext(overrides: Partial<WatchtowerContext> = {}): WatchtowerContext {
  const config = loadWatchtowerRuntimeConfig();
  return {
    agentId: 'mobius:agent:atlas',
    runId: 'run-authz-test',
    cycle: 'C-532',
    cycleObservedAt: new Date().toISOString(),
    grantId: 'CAP-C532-WATCHTOWER-ATLAS',
    policyHash: computeWatchtowerPolicyFingerprint(config),
    purpose: 'authz_test',
    deadlineMs: 30_000,
    ...overrides,
  };
}

describe('Watchtower P0 policy fingerprint binding', () => {
  beforeEach(() => {
    process.env = { ...ENV_SNAPSHOT };
    process.env.WATCHTOWER_ENABLED = 'true';
    process.env.WATCHTOWER_DRY_RUN = 'false';
    process.env.WATCHTOWER_ACTIVE_GRANT_ID = 'CAP-C532-WATCHTOWER-ATLAS';
  });

  afterEach(() => {
    process.env = { ...ENV_SNAPSHOT };
  });

  it('rejects env policy hash that does not match computed runtime fingerprint', () => {
    process.env.WATCHTOWER_POLICY_HASH = 'sha256:deadbeef';
    const config = loadWatchtowerRuntimeConfig();
    const result = assertWatchtowerContext(atlasContext(), config);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.blocked, 'policy_hash_mismatch');
  });

  it('rejects ctx policy hash that matches env but not runtime fingerprint', () => {
    process.env.WATCHTOWER_POLICY_HASH = 'sha256:deadbeef';
    const config = loadWatchtowerRuntimeConfig();
    const result = assertWatchtowerContext(
      atlasContext({ policyHash: 'sha256:deadbeef' }),
      config,
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.blocked, 'policy_hash_mismatch');
  });

  it('assertLivePilotAuthorizationEnv passes when active grant is Hermes (not Atlas probe)', () => {
    const config = loadWatchtowerRuntimeConfig();
    const fp = computeWatchtowerPolicyFingerprint(config);
    process.env.WATCHTOWER_POLICY_HASH = fp;
    process.env.WATCHTOWER_ACTIVE_GRANT_ID = 'CAP-C532-WATCHTOWER-HERMES';
    const env = assertLivePilotAuthorizationEnv(config);
    assert.equal(env.ok, true);
  });

  it('accepts live pilot when published hash and ctx match computed fingerprint', () => {
    const config = loadWatchtowerRuntimeConfig();
    const fp = computeWatchtowerPolicyFingerprint(config);
    process.env.WATCHTOWER_POLICY_HASH = fp;
    const result = assertWatchtowerContext(atlasContext({ policyHash: fp }), config);
    assert.equal(result.ok, true);
  });
});

describe('Watchtower P0 agent-to-grant binding', () => {
  beforeEach(() => {
    process.env = { ...ENV_SNAPSHOT };
    process.env.WATCHTOWER_ENABLED = 'true';
    process.env.WATCHTOWER_DRY_RUN = 'true';
  });

  afterEach(() => {
    process.env = { ...ENV_SNAPSHOT };
  });

  it('denies ATLAS agent presenting HERMES grant when enabled', () => {
    const config = loadWatchtowerRuntimeConfig();
    const fp = computeWatchtowerPolicyFingerprint(config);
    const result = assertWatchtowerContext(
      atlasContext({ grantId: 'CAP-C532-WATCHTOWER-HERMES', policyHash: fp }),
      config,
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.blocked, 'grant_invalid');
  });

  it('rejects future cycleObservedAt', () => {
    const config = loadWatchtowerRuntimeConfig();
    const fp = computeWatchtowerPolicyFingerprint(config);
    const future = new Date(Date.now() + 60_000).toISOString();
    const result = assertWatchtowerContext(
      atlasContext({ cycleObservedAt: future, policyHash: fp }),
      config,
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.message, /future/i);
  });
});