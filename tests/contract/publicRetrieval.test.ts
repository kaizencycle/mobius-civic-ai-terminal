// C-532 Watchtower PR1 — public retrieval gateway contract tests

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { validatePublicUrl, validateWatchtowerFetchUrl } from '@/lib/net/watchtower/url-policy';
import { computeWatchtowerPolicyFingerprint, loadWatchtowerRuntimeConfig } from '@/lib/net/watchtower/config';
import { createInternetGateway } from '@/lib/net/public-retrieval';
import type { WatchtowerContext } from '@/lib/net/watchtower/types';

const ENV_SNAPSHOT = { ...process.env };

function baseContext(overrides: Partial<WatchtowerContext> = {}): WatchtowerContext {
  const config = loadWatchtowerRuntimeConfig();
  return {
    agentId: 'mobius:agent:atlas',
    runId: 'run-test-1',
    cycle: 'C-532',
    cycleObservedAt: new Date().toISOString(),
    grantId: 'CAP-C532-WATCHTOWER-ATLAS',
    policyHash: computeWatchtowerPolicyFingerprint(config),
    purpose: 'contract_test',
    deadlineMs: 30_000,
    ...overrides,
  };
}

describe('Watchtower URL policy (T04)', () => {
  it('denies non-HTTPS and userinfo for strict mode', () => {
    assert.equal(validateWatchtowerFetchUrl('http://earthquake.usgs.gov/foo').ok, false);
    assert.equal(validateWatchtowerFetchUrl('https://user:pass@earthquake.usgs.gov/foo').ok, false);
  });

  it('denies private, metadata, and IP literal targets', () => {
    assert.equal(validatePublicUrl('https://127.0.0.1/', 'watchtower_strict').ok, false);
    assert.equal(validatePublicUrl('https://169.254.169.254/', 'watchtower_strict').ok, false);
    assert.equal(validatePublicUrl('https://10.0.0.5/', 'watchtower_strict').ok, false);
    assert.equal(validatePublicUrl('https://[::1]/', 'watchtower_strict').ok, false);
    assert.equal(validatePublicUrl('https://metadata.google.internal/', 'watchtower_strict').ok, false);
  });

  it('allows registered USGS HTTPS endpoint', () => {
    const result = validateWatchtowerFetchUrl(
      'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
    );
    assert.equal(result.ok, true);
  });

  it('denies unregistered hostnames (arbitrary fetch disabled)', () => {
    const result = validateWatchtowerFetchUrl('https://example.com/');
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, 'host_not_registered');
  });
});

describe('Watchtower gateway flags (T01)', () => {
  beforeEach(() => {
    process.env = { ...ENV_SNAPSHOT };
    process.env.WATCHTOWER_ENABLED = 'false';
    process.env.WATCHTOWER_DRY_RUN = 'true';
  });

  afterEach(() => {
    process.env = { ...ENV_SNAPSHOT };
  });

  it('blocks all tools when disabled', async () => {
    const gateway = createInternetGateway(loadWatchtowerRuntimeConfig());
    const result = await gateway.invoke(baseContext(), 'web.fetch', {
      url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.blocked, 'watchtower_disabled');
  });

  it('blocks network when enabled but dry-run', async () => {
    process.env.WATCHTOWER_ENABLED = 'true';
    process.env.WATCHTOWER_DRY_RUN = 'true';
    const gateway = createInternetGateway(loadWatchtowerRuntimeConfig());
    const result = await gateway.invoke(baseContext(), 'web.fetch', {
      url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.blocked, 'dry_run');
  });
});

describe('Watchtower gateway auth posture (T02)', () => {
  beforeEach(() => {
    process.env = { ...ENV_SNAPSHOT };
    process.env.WATCHTOWER_ENABLED = 'true';
    process.env.WATCHTOWER_DRY_RUN = 'false';
    process.env.WATCHTOWER_ACTIVE_GRANT_ID = 'CAP-C532-WATCHTOWER-ATLAS';
  });

  afterEach(() => {
    process.env = { ...ENV_SNAPSHOT };
  });

  it('denies when active grant env is missing (fail closed)', async () => {
    delete process.env.WATCHTOWER_ACTIVE_GRANT_ID;
    delete process.env.WATCHTOWER_POLICY_HASH;
    const gateway = createInternetGateway(loadWatchtowerRuntimeConfig());
    const result = await gateway.invoke(baseContext(), 'web.fetch', {
      url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.blocked, 'grant_invalid');
      assert.ok(result.provenance.includes('pilot_env'));
    }
  });

  it('denies wrong grant before I/O', async () => {
    process.env.WATCHTOWER_ACTIVE_GRANT_ID = 'CAP-C532-WATCHTOWER-ATLAS';
    process.env.WATCHTOWER_POLICY_HASH = computeWatchtowerPolicyFingerprint(loadWatchtowerRuntimeConfig());
    const gateway = createInternetGateway(loadWatchtowerRuntimeConfig());
    const result = await gateway.invoke(
      baseContext({ grantId: 'CAP-WRONG' }),
      'web.fetch',
      { url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson' },
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.blocked, 'grant_invalid');
  });

  it('denies policy hash mismatch when configured', async () => {
    process.env.WATCHTOWER_ACTIVE_GRANT_ID = 'CAP-C532-WATCHTOWER-ATLAS';
    process.env.WATCHTOWER_POLICY_HASH = 'sha256:deadbeef';
    const gateway = createInternetGateway(loadWatchtowerRuntimeConfig());
    const result = await gateway.invoke(baseContext(), 'web.fetch', {
      url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.blocked, 'policy_hash_mismatch');
  });

  it('records structured provenance on URL policy denial', async () => {
    process.env.WATCHTOWER_ACTIVE_GRANT_ID = 'CAP-C532-WATCHTOWER-ATLAS';
    process.env.WATCHTOWER_POLICY_HASH = computeWatchtowerPolicyFingerprint(loadWatchtowerRuntimeConfig());
    const gateway = createInternetGateway(loadWatchtowerRuntimeConfig());
    const result = await gateway.invoke(baseContext(), 'web.fetch', { url: 'https://example.com/' });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.egress_receipt, 'denied');
      assert.ok(result.error_code);
      assert.ok(result.provenance.includes('url_policy'));
    }
  });
});

describe('Watchtower URL unsafe encodings (T04)', () => {
  it('denies whitespace and backslashes in URL string', () => {
    assert.equal(validateWatchtowerFetchUrl('https://earthquake.usgs.gov/ foo').ok, false);
    assert.equal(validateWatchtowerFetchUrl('https://earthquake.usgs.gov\\@evil.example/').ok, false);
  });
});