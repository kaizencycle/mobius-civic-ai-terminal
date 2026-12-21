/**
 * Fail-closed pilot grant binding. Missing env configuration denies live I/O.
 */

import type { WatchtowerContext } from './types';

const PROPOSED_CAPABILITY_IDS = new Set([
  'CAP-C532-WATCHTOWER-ATLAS',
  'CAP-C532-WATCHTOWER-HERMES',
  'CAP-C532-WATCHTOWER-ECHO',
  'CAP-C532-WATCHTOWER-ZEUS',
]);

/** Phase I pilot: one capability grant per participating agent slug. */
export const PILOT_GRANT_BY_AGENT_SLUG: Readonly<Record<string, string>> = {
  ATLAS: 'CAP-C532-WATCHTOWER-ATLAS',
  HERMES: 'CAP-C532-WATCHTOWER-HERMES',
  ECHO: 'CAP-C532-WATCHTOWER-ECHO',
  ZEUS: 'CAP-C532-WATCHTOWER-ZEUS',
};

export const WATCHTOWER_PILOT_AGENT_SLUGS = Object.keys(PILOT_GRANT_BY_AGENT_SLUG) as Array<
  keyof typeof PILOT_GRANT_BY_AGENT_SLUG
>;

export function configuredActiveGrantId(): string | null {
  const id = process.env.WATCHTOWER_ACTIVE_GRANT_ID?.trim();
  return id || null;
}

export function isGrantIdAllowlisted(grantId: string): boolean {
  const extra = (process.env.WATCHTOWER_ALLOWED_GRANT_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (extra.length > 0) {
    return extra.includes(grantId);
  }
  return PROPOSED_CAPABILITY_IDS.has(grantId);
}

export function agentSlugFromWatchtowerContext(ctx: WatchtowerContext): string | null {
  const slugMatch = ctx.agentId.match(/:agent:([a-z0-9_-]+)/i);
  if (slugMatch?.[1]) {
    return slugMatch[1].replace(/-/g, '_').toUpperCase();
  }
  const bare = ctx.agentId.trim().toUpperCase();
  if (bare in PILOT_GRANT_BY_AGENT_SLUG) {
    return bare;
  }
  return null;
}

export function expectedGrantIdForAgentSlug(agentSlug: string): string | null {
  return PILOT_GRANT_BY_AGENT_SLUG[agentSlug] ?? null;
}

export function assertAgentGrantBinding(ctx: WatchtowerContext): { ok: true } | { ok: false; message: string } {
  const slug = agentSlugFromWatchtowerContext(ctx);
  if (!slug) {
    return { ok: false, message: 'agentId is not a recognized Watchtower pilot agent.' };
  }
  const expected = expectedGrantIdForAgentSlug(slug);
  if (!expected) {
    return { ok: false, message: 'No pilot grant mapping for agent.' };
  }
  if (ctx.grantId !== expected) {
    return {
      ok: false,
      message: `Grant id must match agent capability (expected ${expected} for ${slug}).`,
    };
  }
  if (!isGrantIdAllowlisted(ctx.grantId)) {
    return { ok: false, message: 'Grant id is not on the allowlisted pilot capability set.' };
  }
  return { ok: true };
}