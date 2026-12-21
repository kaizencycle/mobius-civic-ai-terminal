/**
 * Shared bounded public HTTP transport (Watchtower + integrity source auditor).
 */

import type { UrlValidationMode, UrlValidationResult } from '@/lib/net/watchtower/url-policy';
import { validatePublicUrl } from '@/lib/net/watchtower/url-policy';

export type PublicFetchOptions = {
  mode: UrlValidationMode;
  maxRedirects: number;
  timeoutMs: number;
  maxBytes: number;
  userAgent: string;
};

const DEFAULT_OPTIONS: PublicFetchOptions = {
  mode: 'legacy_integrity',
  maxRedirects: 3,
  timeoutMs: 10_000,
  maxBytes: 120_000,
  userAgent: 'Mobius-Public-Retrieval/0.1',
};

export type PublicFetchResult = {
  ok: boolean;
  response: Response | null;
  finalUrl: URL | null;
  redirects: string[];
  validation: UrlValidationResult;
  error: string | null;
};

export async function readLimitedResponseBody(
  response: Response,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean; bytes: number }> {
  if (!response.body) {
    return { text: '', truncated: false, bytes: 0 };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  let truncated = false;

  try {
    while (received < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      const remaining = maxBytes - received;
      if (value.byteLength > remaining) {
        chunks.push(value.slice(0, remaining));
        received += remaining;
        truncated = true;
        await reader.cancel().catch(() => {});
        break;
      }

      chunks.push(value);
      received += value.byteLength;
    }

    if (received >= maxBytes && !truncated) {
      truncated = true;
      await reader.cancel().catch(() => {});
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { text: new TextDecoder().decode(merged), truncated, bytes: received };
}

async function fetchWithManualRedirects(
  initial: URL,
  options: PublicFetchOptions,
): Promise<Omit<PublicFetchResult, 'validation'>> {
  let current = initial;
  const redirects: string[] = [];

  for (let attempt = 0; attempt <= options.maxRedirects; attempt += 1) {
    const response = await fetch(current.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(options.timeoutMs),
      headers: {
        'user-agent': options.userAgent,
        accept: 'application/json, application/atom+xml, application/rss+xml, text/html;q=0.5, */*;q=0.1',
      },
    });

    if (response.status < 300 || response.status >= 400) {
      return { ok: true, response, finalUrl: current, redirects, error: null };
    }

    const location = response.headers.get('location');
    if (!location) {
      return { ok: true, response, finalUrl: current, redirects, error: null };
    }

    const nextValidation = validatePublicUrl(new URL(location, current).toString(), options.mode);
    if (!nextValidation.ok) {
      return {
        ok: false,
        response: null,
        finalUrl: null,
        redirects,
        error: nextValidation.code,
      };
    }

    redirects.push(nextValidation.url.toString());
    current = nextValidation.url;
  }

  return {
    ok: false,
    response: null,
    finalUrl: null,
    redirects,
    error: 'redirect_limit_exceeded',
  };
}

export async function fetchPublicUrl(
  rawUrl: string,
  partialOptions: Partial<PublicFetchOptions> = {},
): Promise<PublicFetchResult> {
  const options: PublicFetchOptions = { ...DEFAULT_OPTIONS, ...partialOptions };
  const validation = validatePublicUrl(rawUrl, options.mode);
  if (!validation.ok) {
    return {
      ok: false,
      response: null,
      finalUrl: null,
      redirects: [],
      validation,
      error: validation.code,
    };
  }

  try {
    const fetched = await fetchWithManualRedirects(validation.url, options);
    return { ...fetched, validation };
  } catch (error) {
    return {
      ok: false,
      response: null,
      finalUrl: null,
      redirects: [],
      validation,
      error: error instanceof Error ? error.message : 'fetch_failed',
    };
  }
}