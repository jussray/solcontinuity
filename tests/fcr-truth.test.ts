import assert from "node:assert/strict";
import test from "node:test";
import { readFcrLegalEvidence } from "../src/api/fcr-truth.js";

const now = Date.parse("2026-12-07T20:00:00.000Z");
const token = "a".repeat(32);
const observedAt = "2026-12-07T19:00:00.000Z";
const receipt = {
  schema: "juss/legal-evidence-receipt@v1",
  project: "solcontinuity",
  source: "truth-weaver",
  researchStatus: "PARTIAL",
  fingerprint: "b".repeat(64),
  freshness: "FRESH",
  observedAt,
  authorizing: false,
  complianceVerified: false
};
const evidence = {
  claimId: "claim-1",
  claimRevision: 4,
  currentClaimRevision: 4,
  evidenceId: "evidence-1",
  evidenceStatus: "pending",
  relation: "context",
  receipt
};
function response(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "content-type": "application/json" }
  });
}
function bridgeFetch(data: Record<string, unknown>, seen: Array<{ url: string; body: unknown }> = []): typeof fetch {
  const queue = [
    response({ jsonrpc: "2.0", id: "solcontinuity-fcr-read", result: { tools: [{ name: "fcr_get_current_truth" }] } }),
    response({
      jsonrpc: "2.0",
      id: "solcontinuity-fcr-read",
      result: { structuredContent: { data } }
    })
  ];
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as unknown : null;
    seen.push({ url: String(input), body });
    return queue.shift() ?? new Response(null, { status: 500 });
  }) as typeof fetch;
}
function projectData(legalEvidence: unknown[] = [evidence]) {
  return {
    project: { slug: "solcontinuity", repositoryIdentifier: "jussray/solcontinuity" },
    legalEvidence,
    legalEvidenceRejectedCount: 0
  };
}

test("reads only the dedicated current-truth tool and returns minimized world evidence", async () => {
  const seen: Array<{ url: string; body: unknown }> = [];
  const result = await readFcrLegalEvidence({
    token,
    fetcher: bridgeFetch(projectData(), seen),
    now
  });
  assert.equal(result.state, "INFERRED");
  assert.equal(result.receipts.length, 1);
  assert.equal(result.receipts[0]?.classification, "INFERRED");
  assert.equal(result.receipts[0]?.fingerprint, "b".repeat(64));
  assert.deepEqual(result.boundary, {
    domain: "world",
    complianceVerified: false,
    actionAuthority: false,
    projectTruthVerified: false
  });
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[1]?.body, {
    jsonrpc: "2.0",
    id: "solcontinuity-fcr-read",
    method: "tools/call",
    params: {
      name: "fcr_get_current_truth",
      arguments: { projectId: "solcontinuity" }
    }
  });
  assert.equal(JSON.stringify(result).includes(token), false);
});

test("rejects a broad or unexpected MCP tool catalog", async () => {
  const fetcher = (async (_input: RequestInfo | URL) => response({
    jsonrpc: "2.0",
    id: "solcontinuity-fcr-read",
    result: { tools: [{ name: "fcr_get_current_truth" }, { name: "fcr_save_task_checkpoint" }] }
  })) as typeof fetch;
  await assert.rejects(
    readFcrLegalEvidence({ token, fetcher, now }),
    /FCR_TOOL_CATALOG_MISMATCH/
  );
});

test("blocks receipts whose claim revision changed after attachment", async () => {
  const changed = { ...evidence, currentClaimRevision: 5 };
  const result = await readFcrLegalEvidence({
    token,
    fetcher: bridgeFetch(projectData([changed])),
    now
  });
  assert.equal(result.state, "BLOCKED");
  assert.equal(result.receipts[0]?.classification, "BLOCKED");
  assert.equal(result.receipts[0]?.reason, "claim_revision_changed");
});

test("keeps stale or unbound receipts UNKNOWN instead of promoting them", async () => {
  const stale = { ...evidence, receipt: { ...receipt, freshness: "STALE" } };
  const result = await readFcrLegalEvidence({
    token,
    fetcher: bridgeFetch(projectData([stale])),
    now
  });
  assert.equal(result.state, "UNKNOWN");
  assert.equal(result.receipts[0]?.classification, "UNKNOWN");
  assert.equal(result.receipts[0]?.reason, "receipt_not_current");
});

test("rejects a mismatched FCR project identity", async () => {
  const data = projectData();
  data.project = { slug: "truth-compass", repositoryIdentifier: "jussray/truth-compass" };
  await assert.rejects(
    readFcrLegalEvidence({ token, fetcher: bridgeFetch(data), now }),
    /FCR_PROJECT_IDENTITY_MISMATCH/
  );
});
