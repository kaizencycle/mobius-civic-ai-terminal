/**
 * PROJECT WATCHTOWER — Phase I gateway types (PR 1).
 * Runtime supplies WatchtowerContext; models must never construct authority fields.
 */

export type WebToolName = 'web.search' | 'web.fetch' | 'web.feed' | 'web.api' | 'web.verify';

export type WatchtowerContext = {
  agentId: string;
  runId: string;
  cycle: string;
  cycleObservedAt: string;
  grantId: string;
  policyHash: string;
  purpose: string;
  deadlineMs: number;
};

export type GatewayBlockReason =
  | 'watchtower_disabled'
  | 'dry_run'
  | 'grant_invalid'
  | 'policy_hash_mismatch'
  | 'deadline_exceeded'
  | 'tool_not_permitted'
  | 'url_policy_denied'
  | 'arbitrary_fetch_disabled'
  | 'source_not_registered'
  | 'not_implemented';

export type GatewaySuccess = {
  ok: true;
  tool: WebToolName;
  status_code: number | null;
  final_url: string | null;
  content_type: string | null;
  retrieved_at: string;
  cache: 'miss' | 'hit' | 'bypass';
  body_preview_bytes: number;
  truncated: boolean;
  packet_ref: string | null;
  content_hash: string | null;
  provenance: string[];
  degraded: boolean;
  warnings: string[];
};

export type GatewayError = {
  ok: false;
  tool: WebToolName;
  blocked: GatewayBlockReason;
  message: string;
  retrieved_at: string;
  sanitized_destination?: string;
  error_code?: string;
  provenance: string[];
  egress_receipt: 'denied' | 'error' | 'none';
};

export type GatewayResult = GatewaySuccess | GatewayError;

export interface InternetGateway {
  invoke(ctx: WatchtowerContext, name: WebToolName, args: unknown): Promise<GatewayResult>;
}