/**
 * Normalize registered public URLs into Evidence Commons resolve requests.
 */

import type { WatchtowerContext } from '@/lib/net/watchtower/types';
import { validateWatchtowerFetchUrl } from '@/lib/net/watchtower/url-policy';
import { inferResourceFormat, providerIdForHostname } from '@/lib/net/watchtower/source-registry';

export type WatchtowerNormalizedUrlRequest = {
  providerId: string;
  resourceClass: string;
  query: string;
  parameters: Record<string, string>;
  format: string;
  locale: string;
  jurisdiction: string;
  sourceUrl: string;
};

export function requesterAgentFromWatchtowerContext(ctx: WatchtowerContext): string {
  const slugMatch = ctx.agentId.match(/:agent:([a-z0-9_-]+)/i);
  if (slugMatch?.[1]) {
    return slugMatch[1].replace(/-/g, '_').toUpperCase();
  }
  if (/^(ATLAS|ZEUS|HERMES|ECHO|AUREA|JADE|EVE|DAEDALUS)$/i.test(ctx.agentId)) {
    return ctx.agentId.toUpperCase();
  }
  return 'WATCHTOWER';
}

export function buildNormalizedUrlRequest(
  url: string,
): WatchtowerNormalizedUrlRequest | { error: string } {
  const validated = validateWatchtowerFetchUrl(url);
  if (!validated.ok) {
    return { error: validated.message };
  }

  const providerId = providerIdForHostname(validated.url.hostname);
  if (!providerId) {
    return { error: 'Hostname is not on the Phase I registered public source list.' };
  }

  const pathQuery = `${validated.url.pathname}${validated.url.search}`;
  return {
    providerId,
    resourceClass: 'watchtower_registered_url',
    query: pathQuery || '/',
    parameters: { canonical_url: validated.url.href.split('#')[0] ?? validated.url.href },
    format: inferResourceFormat(validated.url.pathname),
    locale: 'en-us',
    jurisdiction: 'global',
    sourceUrl: validated.url.href,
  };
}

export function buildEvidenceResolveBody(
  ctx: WatchtowerContext,
  normalized: WatchtowerNormalizedUrlRequest,
  options: { historicalOnly?: boolean; purpose?: string } = {},
) {
  return {
    requesterAgent: requesterAgentFromWatchtowerContext(ctx),
    purpose: options.purpose ?? ctx.purpose,
    independentWitnessRequired: false,
    historicalOnly: options.historicalOnly ?? false,
    request: {
      providerId: normalized.providerId,
      resourceClass: normalized.resourceClass,
      query: normalized.query,
      parameters: normalized.parameters,
      format: normalized.format,
      locale: normalized.locale,
      jurisdiction: normalized.jurisdiction,
    },
  };
}