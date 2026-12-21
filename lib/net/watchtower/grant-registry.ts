/**
 * Fail-closed pilot grant binding. Missing env configuration denies live I/O.
 */

const PROPOSED_CAPABILITY_IDS = new Set([
  'CAP-C532-WATCHTOWER-ATLAS',
  'CAP-C532-WATCHTOWER-HERMES',
  'CAP-C532-WATCHTOWER-ECHO',
  'CAP-C532-WATCHTOWER-ZEUS',
]);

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