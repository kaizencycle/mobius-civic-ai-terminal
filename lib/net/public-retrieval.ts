/**
 * PROJECT WATCHTOWER — Internet gateway (PR 1).
 * Internal dispatcher only — not exposed via public MCP.
 */

import { createHash } from 'node:crypto';
import { recordEgress, safeDestination, type NetEgressReceipt } from '@/lib/net/egress-core';
import { withEgressContext } from '@/lib/net/egress';
import { fetchPublicUrl, readLimitedResponseBody } from '@/lib/net/public-retrieval-transport';
import {
  computeWatchtowerPolicyFingerprint,
  loadWatchtowerRuntimeConfig,
  type WatchtowerRuntimeConfig,
} from '@/lib/net/watchtower/config';
import { assertLivePilotAuthorizationEnv, assertWatchtowerContext } from '@/lib/net/watchtower/context-guard';
import { sanitizeUrlForLog, validateWatchtowerFetchUrl } from '@/lib/net/watchtower/url-policy';
import type {
  GatewayError,
  GatewayResult,
  InternetGateway,
  WatchtowerContext,
  WebToolName,
} from '@/lib/net/watchtower/types';

function gatewayError(
  tool: WebToolName,
  blocked: GatewayError['blocked'],
  message: string,
  options: {
    sanitizedDestination?: string;
    errorCode?: string;
    provenance?: string[];
    egressReceipt?: GatewayError['egress_receipt'];
  } = {},
): GatewayError {
  return {
    ok: false,
    tool,
    blocked,
    message,
    retrieved_at: new Date().toISOString(),
    sanitized_destination: options.sanitizedDestination,
    error_code: options.errorCode,
    provenance: options.provenance ?? ['watchtower_gateway'],
    egress_receipt: options.egressReceipt ?? 'none',
  };
}

function recordEgressOutcome(args: {
  ctx: WatchtowerContext;
  url: string;
  reason: string;
  result: 'denied' | 'error';
}): void {
  const { host, path } = safeDestination(args.url);
  const receipt: NetEgressReceipt = {
    event: 'NET_EGRESS',
    timestamp: new Date().toISOString(),
    cycle: args.ctx.cycle,
    actor: mapAgentToEgressActor(args.ctx.agentId),
    trigger: 'cron',
    destination_host: host,
    destination_path: path,
    method: 'GET',
    authority: 'WATCHTOWER_GATEWAY',
    authority_scope: 'watchtower_phase_i',
    expected_destination: false,
    credential_class: 'none',
    reason: args.reason,
    source_epicon: 'EPICON-C-532-WATCHTOWER-PHASE-I',
    derived_from: args.ctx.runId,
    result: args.result,
    persistent_effect: 'none',
    duration_ms: 0,
  };
  recordEgress(receipt);
}

function mapAgentToEgressActor(agentId: string): NetEgressReceipt['actor'] {
  const slug = agentId.toLowerCase();
  if (slug.includes('atlas')) return 'ATLAS';
  if (slug.includes('zeus')) return 'ZEUS';
  if (slug.includes('hermes')) return 'HERMES';
  if (slug.includes('echo')) return 'ECHO';
  if (slug.includes('eve')) return 'EVE';
  if (slug.includes('jade')) return 'JADE';
  if (slug.includes('aurea')) return 'AUREA';
  if (slug.includes('daedalus')) return 'DAEDALUS';
  return 'SYSTEM';
}

function contentHash(text: string): string {
  return `sha256:${createHash('sha256').update(text).digest('hex')}`;
}

type WebFetchArgs = { url?: string };

function parseFetchArgs(args: unknown): WebFetchArgs | null {
  if (args == null || typeof args !== 'object') return null;
  const url = (args as WebFetchArgs).url;
  if (typeof url !== 'string') return null;
  return { url };
}

async function invokeWebFetch(
  ctx: WatchtowerContext,
  config: WatchtowerRuntimeConfig,
  args: unknown,
): Promise<GatewayResult> {
  const parsed = parseFetchArgs(args);
  if (!parsed?.url) {
    return gatewayError('web.fetch', 'tool_not_permitted', 'web.fetch requires a string url field.');
  }

  const precheck = validateWatchtowerFetchUrl(parsed.url);
  if (!precheck.ok) {
    recordEgressOutcome({ ctx, url: parsed.url, reason: precheck.code, result: 'denied' });
    return gatewayError('web.fetch', 'url_policy_denied', precheck.message, {
      sanitizedDestination: parsed.url.split('?')[0],
      errorCode: precheck.code,
      provenance: ['watchtower_gateway', 'url_policy'],
      egressReceipt: 'denied',
    });
  }

  const sanitized = sanitizeUrlForLog(precheck.url);

  return withEgressContext(
    {
      actor: mapAgentToEgressActor(ctx.agentId),
      trigger: 'cron',
      reason: ctx.purpose,
      source_epicon: 'EPICON-C-532-WATCHTOWER-PHASE-I',
      derived_from: ctx.runId,
      expected_destination: true,
    },
    async () => {
      const fetched = await fetchPublicUrl(precheck.url.toString(), {
        mode: 'watchtower_strict',
        maxRedirects: config.maxRedirects,
        timeoutMs: config.maxRequestMs,
        maxBytes: config.maxBodyBytes,
        userAgent: 'Mobius-Watchtower-Gateway/0.1',
      });

      if (!fetched.ok || !fetched.response || !fetched.finalUrl) {
        const code = fetched.error ?? 'fetch_failed';
        recordEgressOutcome({ ctx, url: sanitized, reason: code, result: 'error' });
        return gatewayError('web.fetch', 'url_policy_denied', code, {
          sanitizedDestination: sanitized,
          errorCode: code,
          provenance: ['watchtower_gateway', 'transport', `redirects:${fetched.redirects.length}`],
          egressReceipt: 'error',
        });
      }

      const limited = await readLimitedResponseBody(fetched.response, config.maxBodyBytes);
      const retrievedAt = new Date().toISOString();

      return {
        ok: true,
        tool: 'web.fetch',
        status_code: fetched.response.status,
        final_url: fetched.finalUrl.toString(),
        content_type: fetched.response.headers.get('content-type'),
        retrieved_at: retrievedAt,
        cache: 'miss',
        body_preview_bytes: limited.bytes,
        truncated: limited.truncated,
        packet_ref: null,
        content_hash: contentHash(limited.text),
        provenance: ['watchtower_gateway', `redirects:${fetched.redirects.length}`],
        degraded: !fetched.response.ok || limited.truncated,
        warnings: limited.truncated ? ['response_body_truncated'] : [],
      };
    },
  );
}

function notImplemented(tool: WebToolName): GatewayResult {
  return gatewayError(
    tool,
    'not_implemented',
    `${tool} is not wired in PR 1; use registered source adapters in PR 2–3.`,
  );
}

export function createInternetGateway(config: WatchtowerRuntimeConfig = loadWatchtowerRuntimeConfig()): InternetGateway {
  return {
    async invoke(ctx: WatchtowerContext, name: WebToolName, args: unknown): Promise<GatewayResult> {
      if (!config.enabled) {
        return gatewayError(name, 'watchtower_disabled', 'Watchtower is disabled (WATCHTOWER_ENABLED=false).');
      }
      if (config.dryRun) {
        return gatewayError(name, 'dry_run', 'Watchtower dry-run: no external I/O.');
      }

      const envAuth = assertLivePilotAuthorizationEnv(config);
      if (!envAuth.ok) {
        return gatewayError(name, envAuth.blocked, envAuth.message, {
          provenance: ['watchtower_gateway', 'pilot_env'],
          egressReceipt: 'none',
        });
      }

      const guard = assertWatchtowerContext(ctx, config);
      if (!guard.ok) {
        return gatewayError(name, guard.blocked, guard.message, {
          provenance: ['watchtower_gateway', 'context_guard'],
          egressReceipt: 'none',
        });
      }

      switch (name) {
        case 'web.fetch':
          return invokeWebFetch(ctx, config, args);
        case 'web.search':
        case 'web.feed':
        case 'web.api':
        case 'web.verify':
          return notImplemented(name);
        default: {
          const exhaustive: never = name;
          return gatewayError(exhaustive, 'tool_not_permitted', 'Unknown tool.');
        }
      }
    },
  };
}

export { loadWatchtowerRuntimeConfig, computeWatchtowerPolicyFingerprint };
export type { WatchtowerContext, WebToolName, GatewayResult, InternetGateway };