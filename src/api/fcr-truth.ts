const DEFAULT_ENDPOINT = "https://api.foundercontrolroom.org/mcp/portfolio/solcontinuity";
const PROTOCOL_VERSION = "2025-11-25";
const PROJECT_ID = "solcontinuity";
const EXPECTED_REPOSITORY = "jussray/solcontinuity";
const ALLOWED_TOOLS = ["fcr_get_current_truth"] as const;
const MAX_RESPONSE_BYTES = 512 * 1024;
const MAX_EVIDENCE_AGE_MS = 24 * 60 * 60 * 1000;

type JsonRecord = Record<string, unknown>;
export type FcrEvidenceClassification = "INFERRED" | "UNKNOWN" | "BLOCKED";

export interface FcrLegalEvidenceItem {
  readonly claimId: string;
  readonly claimRevision: number;
  readonly currentClaimRevision: number;
  readonly evidenceId: string;
  readonly researchStatus: string;
  readonly fingerprint: string;
  readonly freshness: "FRESH" | "STALE" | "UNBOUND";
  readonly observedAt: string;
  readonly classification: FcrEvidenceClassification;
  readonly reason: string | null;
}

export interface FcrLegalEvidenceSnapshot {
  readonly state: FcrEvidenceClassification;
  readonly checkedAt: string;
  readonly project: typeof PROJECT_ID;
  readonly repository: typeof EXPECTED_REPOSITORY;
  readonly receipts: readonly FcrLegalEvidenceItem[];
  readonly rejectedCount: number;
  readonly boundary: {
    readonly domain: "world";
    readonly complianceVerified: false;
    readonly actionAuthority: false;
    readonly projectTruthVerified: false;
  };
}

export interface ReadFcrLegalEvidenceOptions {
  readonly token: string;
  readonly endpoint?: string;
  readonly fetcher?: typeof fetch;
  readonly now?: number;
}

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function safeEndpoint(value: string): URL {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.origin !== "https://api.foundercontrolroom.org" ||
    url.pathname !== "/mcp/portfolio/solcontinuity" ||
    url.username || url.password || url.search || url.hash
  ) throw new Error("FCR_ENDPOINT_NOT_APPROVED");
  return url;
}

async function boundedJson(response: Response): Promise<unknown> {
  if (!(response.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) {
    throw new Error("FCR_NON_JSON_RESPONSE");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("FCR_EMPTY_RESPONSE");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let raw = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) throw new Error("FCR_RESPONSE_TOO_LARGE");
      raw += decoder.decode(value, { stream: true });
    }
    return JSON.parse(raw + decoder.decode()) as unknown;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function rpc(
  endpoint: URL,
  token: string,
  method: string,
  params: JsonRecord,
  fetcher: typeof fetch
): Promise<JsonRecord> {
  const id = "solcontinuity-fcr-read";
  const response = await fetcher(endpoint, {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "MCP-Protocol-Version": PROTOCOL_VERSION
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12_000)
  });
  if (!response.ok) throw new Error("FCR_HTTP_ERROR");
  const payload: unknown = await boundedJson(response);
  if (!isRecord(payload) || payload.jsonrpc !== "2.0" || payload.id !== id) {
    throw new Error("FCR_INVALID_JSON_RPC_ENVELOPE");
  }
  if (isRecord(payload.error)) throw new Error("FCR_MCP_CALL_FAILED");
  if (!isRecord(payload.result)) throw new Error("FCR_MISSING_MCP_RESULT");
  return payload.result;
}

function classifyItem(value: unknown, now: number): FcrLegalEvidenceItem | null {
  if (!isRecord(value) || !isRecord(value.receipt)) return null;
  const receipt = value.receipt;
  const claimId = value.claimId;
  const evidenceId = value.evidenceId;
  const claimRevision = value.claimRevision;
  const currentClaimRevision = value.currentClaimRevision;
  const researchStatus = receipt.researchStatus;
  const fingerprint = receipt.fingerprint;
  const freshness = receipt.freshness;
  const observedAt = receipt.observedAt;

  if (
    typeof claimId !== "string" || !claimId.trim() || claimId.length > 128 ||
    typeof evidenceId !== "string" || !evidenceId.trim() || evidenceId.length > 128 ||
    !Number.isSafeInteger(claimRevision) || Number(claimRevision) < 1 ||
    !Number.isSafeInteger(currentClaimRevision) || Number(currentClaimRevision) < 1 ||
    value.evidenceStatus !== "pending" || value.relation !== "context" ||
    receipt.schema !== "juss/legal-evidence-receipt@v1" ||
    receipt.project !== PROJECT_ID || receipt.source !== "truth-weaver" ||
    receipt.authorizing !== false || receipt.complianceVerified !== false ||
    typeof researchStatus !== "string" ||
    !["VERIFIED_SOURCES", "PARTIAL", "JURISDICTION UNKNOWN", "LIVE_RETRIEVAL_UNAVAILABLE"].includes(researchStatus) ||
    typeof fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(fingerprint) || /^0+$/.test(fingerprint) ||
    typeof freshness !== "string" || !["FRESH", "STALE", "UNBOUND"].includes(freshness) ||
    typeof observedAt !== "string"
  ) return null;

  const observedTime = Date.parse(observedAt);
  if (!Number.isFinite(observedTime) || observedTime <= 0 || new Date(observedTime).toISOString() !== observedAt || observedTime > now) {
    return null;
  }

  const base = {
    claimId,
    claimRevision: Number(claimRevision),
    currentClaimRevision: Number(currentClaimRevision),
    evidenceId,
    researchStatus,
    fingerprint,
    freshness: freshness as FcrLegalEvidenceItem["freshness"],
    observedAt
  };

  if (base.claimRevision !== base.currentClaimRevision) {
    return { ...base, classification: "BLOCKED", reason: "claim_revision_changed" };
  }
  if (base.freshness !== "FRESH" || now - observedTime > MAX_EVIDENCE_AGE_MS) {
    return { ...base, classification: "UNKNOWN", reason: "receipt_not_current" };
  }
  return { ...base, classification: "INFERRED", reason: null };
}

export async function readFcrLegalEvidence(options: ReadFcrLegalEvidenceOptions): Promise<FcrLegalEvidenceSnapshot> {
  const token = options.token.trim();
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) throw new Error("FCR_READ_TOKEN_INVALID");
  const endpoint = safeEndpoint(options.endpoint ?? DEFAULT_ENDPOINT);
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? Date.now();

  const catalog = await rpc(endpoint, token, "tools/list", {}, fetcher);
  const tools = Array.isArray(catalog.tools) ? catalog.tools : [];
  const names = tools.map((tool) => isRecord(tool) && typeof tool.name === "string" ? tool.name : "");
  if (names.length !== 1 || names[0] !== ALLOWED_TOOLS[0]) throw new Error("FCR_TOOL_CATALOG_MISMATCH");

  const call = await rpc(endpoint, token, "tools/call", {
    name: ALLOWED_TOOLS[0],
    arguments: { projectId: PROJECT_ID }
  }, fetcher);
  if (call.isError === true || !isRecord(call.structuredContent)) throw new Error("FCR_TOOL_RESULT_INVALID");
  const data = call.structuredContent.data;
  if (!isRecord(data) || !isRecord(data.project) ||
      data.project.slug !== PROJECT_ID || data.project.repositoryIdentifier !== EXPECTED_REPOSITORY) {
    throw new Error("FCR_PROJECT_IDENTITY_MISMATCH");
  }

  const rawReceipts = Array.isArray(data.legalEvidence) ? data.legalEvidence : [];
  const receipts: FcrLegalEvidenceItem[] = [];
  let rejectedCount = Number.isSafeInteger(data.legalEvidenceRejectedCount) && Number(data.legalEvidenceRejectedCount) >= 0
    ? Number(data.legalEvidenceRejectedCount)
    : 1;
  for (const raw of rawReceipts.slice(0, 20)) {
    const item = classifyItem(raw, now);
    if (!item) {
      rejectedCount += 1;
      continue;
    }
    receipts.push(item);
  }
  if (rawReceipts.length > 20) rejectedCount += rawReceipts.length - 20;

  const state: FcrEvidenceClassification = rejectedCount > 0 || receipts.some((item) => item.classification === "BLOCKED")
    ? "BLOCKED"
    : receipts.some((item) => item.classification === "INFERRED")
      ? "INFERRED"
      : "UNKNOWN";

  return {
    state,
    checkedAt: new Date(now).toISOString(),
    project: PROJECT_ID,
    repository: EXPECTED_REPOSITORY,
    receipts,
    rejectedCount,
    boundary: {
      domain: "world",
      complianceVerified: false,
      actionAuthority: false,
      projectTruthVerified: false
    }
  };
}
