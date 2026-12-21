import { env } from '@/lib/env';
import type {
  EvidenceDetailResponse,
  EvidenceListResponse,
  EvidencePacket,
  EvidenceResolveResponse,
} from '@/lib/evidence/types';

function brokerBaseUrl(): string {
  return (
    env.MOBIUS_BROKER_URL ||
    process.env.RENDER_THOUGHT_BROKER_URL ||
    process.env.NEXT_PUBLIC_THOUGHT_BROKER_URL ||
    'http://localhost:4005'
  ).replace(/\/+$/, '');
}

function brokerHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const apiKey = process.env.BROKER_API_KEY || process.env.API_KEY;
  if (apiKey) {
    headers['x-api-key'] = apiKey;
  }
  return headers;
}

function degraded(error: string): { degraded: true; brokerReachable: false; ok: false; error: string } {
  return { ok: false, degraded: true, brokerReachable: false, error };
}

export async function brokerResolve(body: unknown): Promise<EvidenceResolveResponse> {
  try {
    const response = await fetch(`${brokerBaseUrl()}/v1/evidence/resolve`, {
      method: 'POST',
      headers: brokerHeaders(),
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    const payload = (await response.json()) as EvidenceResolveResponse;
    if (!response.ok) {
      return { ...payload, ok: false, brokerReachable: true, error: payload.error ?? `broker_${response.status}` };
    }
    return { ...payload, ok: true, brokerReachable: true };
  } catch (error) {
    return degraded(error instanceof Error ? error.message : 'broker_unreachable');
  }
}

export async function brokerListPackets(limit = 50): Promise<EvidenceListResponse> {
  try {
    const response = await fetch(`${brokerBaseUrl()}/v1/evidence/packets?limit=${limit}`, {
      headers: brokerHeaders(),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    const payload = (await response.json()) as EvidenceListResponse;
    if (!response.ok) {
      return { ...payload, ok: false, brokerReachable: true, error: payload.error ?? `broker_${response.status}` };
    }
    return { ...payload, ok: true, brokerReachable: true };
  } catch (error) {
    return degraded(error instanceof Error ? error.message : 'broker_unreachable');
  }
}

/** Metadata + reuse lineage (no payload body). */
export async function brokerGetPacket(packetId: string): Promise<EvidenceDetailResponse> {
  try {
    const response = await fetch(`${brokerBaseUrl()}/v1/evidence/packets/${encodeURIComponent(packetId)}`, {
      headers: brokerHeaders(),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    const payload = (await response.json()) as EvidenceDetailResponse;
    if (!response.ok) {
      return { ...payload, ok: false, brokerReachable: true, error: payload.error ?? `broker_${response.status}` };
    }
    return { ...payload, ok: true, brokerReachable: true };
  } catch (error) {
    return degraded(error instanceof Error ? error.message : 'broker_unreachable');
  }
}

/** Authorized payload read — Substrate POST /packets/:id/payload (records reuse lineage). */
export async function brokerReadPayload(
  packetId: string,
  input: { requesterAgent: string; purpose: string },
): Promise<EvidenceDetailResponse> {
  try {
    const response = await fetch(
      `${brokerBaseUrl()}/v1/evidence/packets/${encodeURIComponent(packetId)}/payload`,
      {
        method: 'POST',
        headers: brokerHeaders(),
        body: JSON.stringify(input),
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      },
    );
    const payload = (await response.json()) as EvidenceDetailResponse;
    if (!response.ok) {
      return { ...payload, ok: false, brokerReachable: true, error: payload.error ?? `broker_${response.status}` };
    }
    return { ...payload, ok: true, brokerReachable: true };
  } catch (error) {
    return degraded(error instanceof Error ? error.message : 'broker_unreachable');
  }
}

export async function brokerGetPacketWithPayload(
  packetId: string,
  input: { requesterAgent: string; purpose: string },
): Promise<EvidenceDetailResponse> {
  const meta = await brokerGetPacket(packetId);
  if (!meta.ok || meta.degraded) {
    return meta;
  }
  const payloadRead = await brokerReadPayload(packetId, input);
  if (!payloadRead.ok || payloadRead.degraded) {
    return {
      ...meta,
      ok: false,
      degraded: payloadRead.degraded,
      brokerReachable: payloadRead.brokerReachable ?? true,
      decision: payloadRead.decision,
      reason: payloadRead.reason,
      error: payloadRead.error ?? 'payload_read_denied',
    };
  }
  const refreshed = await brokerGetPacket(packetId);
  const lineage = refreshed.ok ? refreshed : meta;
  const reuseEvents =
    payloadRead.reuseEvents ?? refreshed.reuseEvents ?? meta.reuseEvents;
  return {
    ...lineage,
    ok: true,
    brokerReachable: true,
    packet: payloadRead.packet ?? lineage.packet,
    payload: payloadRead.payload,
    decision: payloadRead.decision,
    reason: payloadRead.reason,
    summary: payloadRead.summary ?? lineage.summary,
    reuseEvents,
  };
}

export type BrokerMockAcquireResponse = {
  ok: boolean;
  degraded?: boolean;
  brokerReachable?: boolean;
  simulated?: boolean;
  packet?: EvidencePacket;
  error?: string;
};

export async function brokerMockAcquire(
  preferredPacketId: string,
  body: unknown,
): Promise<BrokerMockAcquireResponse> {
  try {
    const response = await fetch(
      `${brokerBaseUrl()}/v1/evidence/packets/${encodeURIComponent(preferredPacketId)}/mock-acquire`,
      {
        method: 'POST',
        headers: brokerHeaders(),
        body: JSON.stringify(body),
        cache: 'no-store',
        signal: AbortSignal.timeout(12_000),
      },
    );
    const payload = (await response.json()) as BrokerMockAcquireResponse & { ok?: boolean; error?: string };
    if (!response.ok) {
      return {
        ok: false,
        brokerReachable: true,
        degraded: payload.degraded,
        simulated: payload.simulated,
        packet: payload.packet,
        error: payload.error ?? `broker_${response.status}`,
      };
    }
    return {
      ok: Boolean(payload.ok),
      brokerReachable: true,
      degraded: payload.degraded,
      simulated: payload.simulated,
      packet: payload.packet,
      error: payload.error,
    };
  } catch (error) {
    return degraded(error instanceof Error ? error.message : 'broker_unreachable');
  }
}

type BrokerCandidateResponse = { ok?: boolean; error?: string; degraded?: boolean };

export async function brokerSubmitCandidates(
  body: unknown,
): Promise<{ ok: boolean; degraded?: boolean; brokerReachable?: boolean; error?: string }> {
  try {
    const response = await fetch(`${brokerBaseUrl()}/v1/evidence/candidates`, {
      method: 'POST',
      headers: brokerHeaders(),
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    let payload: BrokerCandidateResponse = {};
    try {
      payload = (await response.json()) as BrokerCandidateResponse;
    } catch {
      const serverError = response.status >= 500;
      return {
        ok: false,
        brokerReachable: serverError ? false : true,
        degraded: true,
        error: `broker_${response.status}_invalid_body`,
      };
    }
    const serverError = response.status >= 500;
    const flaggedDegraded = Boolean(payload.degraded) || serverError;
    if (!response.ok || !payload.ok) {
      return {
        ok: false,
        brokerReachable: !serverError,
        degraded: flaggedDegraded,
        error: payload.error ?? `broker_${response.status}`,
      };
    }
    return { ok: true, brokerReachable: true, degraded: payload.degraded, error: payload.error };
  } catch (error) {
    return degraded(error instanceof Error ? error.message : 'broker_unreachable');
  }
}
