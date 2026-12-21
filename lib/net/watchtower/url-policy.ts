/**
 * Public URL policy for Watchtower (HTTPS-only, fail-closed).
 * Legacy integrity auditor uses {@link validateLegacyPublicUrl} with relaxed http allowance.
 */

export type UrlValidationMode = 'watchtower_strict' | 'legacy_integrity';

export type UrlValidationResult =
  | { ok: true; url: URL }
  | { ok: false; code: string; message: string };

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  'metadata.google.internal',
  'metadata.goog',
]);

/** Phase I registered free-public hosts (exact or subdomain). Expand only via reviewed policy. */
export const WATCHTOWER_REGISTERED_HOSTS: readonly string[] = [
  'earthquake.usgs.gov',
  'api.weather.gov',
  'eonet.gsfc.nasa.gov',
  'www.federalregister.gov',
  'api.worldbank.org',
  'api.crossref.org',
  'export.arxiv.org',
  'api.gdeltproject.org',
  'www.govtrack.us',
  'en.wikipedia.org',
  'api.coingecko.com',
] as const;

function isIpv4Literal(host: string): boolean {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
}

function isPrivateIpv4Dotted(host: string): boolean {
  if (!isIpv4Literal(host)) return false;
  const parts = host.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.some((p) => !Number.isFinite(p) || p > 255)) return true;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

function isIpv6Literal(host: string): boolean {
  return host.includes(':');
}

function isBlockedIpv6Literal(host: string): boolean {
  const normalized = host.toLowerCase();
  if (normalized === '::1') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA
  if (normalized.startsWith('fe80')) return true; // link-local
  if (normalized.includes('::ffff:')) return true; // IPv4-mapped — deny in Phase I
  return false;
}

function hostnameMatchesRegistry(hostname: string): boolean {
  const host = hostname.toLowerCase();
  for (const allowed of WATCHTOWER_REGISTERED_HOSTS) {
    if (host === allowed || host.endsWith(`.${allowed}`)) return true;
  }
  return false;
}

function validatePort(url: URL, httpsOnly: boolean): UrlValidationResult | null {
  if (url.username || url.password) {
    return { ok: false, code: 'userinfo_forbidden', message: 'URL userinfo is not permitted.' };
  }
  const port = url.port;
  if (httpsOnly) {
    if (url.protocol !== 'https:') {
      return { ok: false, code: 'https_required', message: 'Watchtower requires HTTPS.' };
    }
    if (port && port !== '443') {
      return { ok: false, code: 'port_forbidden', message: 'Non-standard ports are not permitted.' };
    }
  } else if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, code: 'protocol_forbidden', message: 'Only http/https URLs are permitted.' };
  }
  return null;
}

function validateHostShape(hostname: string, mode: UrlValidationMode): UrlValidationResult | null {
  const host = hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(host)) {
    return { ok: false, code: 'host_blocked', message: 'Hostname is blocked.' };
  }
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    return { ok: false, code: 'host_blocked', message: 'Internal hostname suffix blocked.' };
  }
  if (isIpv4Literal(host) && isPrivateIpv4Dotted(host)) {
    return { ok: false, code: 'private_ipv4', message: 'Private IPv4 targets are blocked.' };
  }
  if (mode === 'watchtower_strict' && isIpv4Literal(host)) {
    return { ok: false, code: 'ip_literal_forbidden', message: 'IP literal targets are disabled for Watchtower fetch.' };
  }
  if (isIpv6Literal(host) && isBlockedIpv6Literal(host)) {
    return { ok: false, code: 'private_ipv6', message: 'Non-public IPv6 targets are blocked.' };
  }
  if (mode === 'watchtower_strict' && isIpv6Literal(host)) {
    return { ok: false, code: 'ip_literal_forbidden', message: 'IP literal targets are disabled for Watchtower fetch.' };
  }
  return null;
}

function rejectUnsafeUrlCharacters(raw: string): UrlValidationResult | null {
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) {
    return { ok: false, code: 'unsafe_characters', message: 'URL contains disallowed control or escape characters.' };
  }
  if (/\s/.test(raw)) {
    return { ok: false, code: 'unsafe_characters', message: 'URL must not contain whitespace.' };
  }
  return null;
}

export function validatePublicUrl(raw: string, mode: UrlValidationMode): UrlValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, code: 'empty_url', message: 'URL is required.' };
  }

  const unsafe = rejectUnsafeUrlCharacters(trimmed);
  if (unsafe) return unsafe;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, code: 'invalid_url', message: 'URL could not be parsed.' };
  }

  if (url.href.includes('\\')) {
    return { ok: false, code: 'unsafe_characters', message: 'URL must not contain backslashes.' };
  }

  const httpsOnly = mode === 'watchtower_strict';
  const portError = validatePort(url, httpsOnly);
  if (portError) return portError;

  const hostError = validateHostShape(url.hostname, mode);
  if (hostError) return hostError;

  if (mode === 'watchtower_strict' && !hostnameMatchesRegistry(url.hostname)) {
    return {
      ok: false,
      code: 'host_not_registered',
      message: 'Hostname is not on the Phase I registered public source list.',
    };
  }

  return { ok: true, url };
}

export function validateLegacyPublicUrl(raw: string): UrlValidationResult {
  return validatePublicUrl(raw, 'legacy_integrity');
}

export function validateWatchtowerFetchUrl(raw: string): UrlValidationResult {
  return validatePublicUrl(raw, 'watchtower_strict');
}

export function sanitizeUrlForLog(url: URL): string {
  return `${url.protocol}//${url.host}${url.pathname}`;
}