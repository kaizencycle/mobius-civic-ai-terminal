/**
 * Maps registered Watchtower hosts to Evidence Commons provider identifiers.
 */

import { WATCHTOWER_REGISTERED_HOSTS } from '@/lib/net/watchtower/url-policy';

function registeredBaseHost(hostname: string): string | null {
  const host = hostname.toLowerCase();
  for (const allowed of WATCHTOWER_REGISTERED_HOSTS) {
    if (host === allowed || host.endsWith(`.${allowed}`)) {
      return allowed;
    }
  }
  return null;
}

export function providerIdForHostname(hostname: string): string | null {
  const base = registeredBaseHost(hostname);
  return base;
}

export function inferResourceFormat(pathname: string): string {
  const path = pathname.toLowerCase();
  if (path.endsWith('.geojson') || path.includes('geojson')) return 'geojson';
  if (path.endsWith('.json') || path.endsWith('.jsonld')) return 'json';
  if (path.endsWith('.xml')) return 'xml';
  if (path.endsWith('.atom') || path.endsWith('.rss') || path.endsWith('/feed') || path.endsWith('/rss')) {
    return 'feed';
  }
  return 'bytes';
}