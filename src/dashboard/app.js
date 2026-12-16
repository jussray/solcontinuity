const tabs = Array.from(document.querySelectorAll("[data-tab]"));
const panels = Array.from(document.querySelectorAll("[data-panel]"));
const announcement = document.getElementById("announcement");
const editor = document.getElementById("manifest-editor");
const auditOutput = document.getElementById("audit-output");
const providerOutput = document.getElementById("provider-output");
const providerSamplesRoot = document.getElementById("provider-samples");
const apiStatus = document.getElementById("api-status");
const analyticsStatus = document.getElementById("analytics-status");
const evidenceMode = document.getElementById("evidence-mode");
const overviewEvidence = document.getElementById("overview-evidence");
const evidenceSummary = document.getElementById("evidence-summary");
const evidenceHistory = document.getElementById("evidence-history");
const fcrEvidenceSummary = document.getElementById("fcr-evidence-summary");
const fcrEvidenceHistory = document.getElementById("fcr-evidence-history");
const proofGateSummary = document.getElementById("proof-gate-summary");
let sessionEpoch = 0;

const proofGateElements = {
  strictTypeScript: [document.getElementById("strict-typescript-gate"), document.getElementById("strict-typescript-state")],
  nodeTests: [document.getElementById("node-tests-gate"), document.getElementById("node-tests-state")],
  pythonTests: [document.getElementById("python-tests-gate"), document.getElementById("python-tests-state")],
  manifestRiskTests: [document.getElementById("manifest-risk-gate"), document.getElementById("manifest-risk-state")],
  playwright: [document.getElementById("playwright-gate"), document.getElementById("playwright-state")],
  automatedPackageSelfHost: [document.getElementById("package-self-host-gate"), document.getElementById("package-self-host-state")],
  liveDevnet: [document.getElementById("live-devnet-gate"), document.getElementById("live-devnet-state")],
  externalSelfHost: [document.getElementById("external-self-host-gate"), document.getElementById("external-self-host-state")]
};

const sampleManifest = {
  schemaVersion: "1.0",
  name: "Platform-neutral JSON-RPC reference",
  description: "Reference application-layer continuity manifest.",
  platform: "evm",
  environment: "mainnet",
  sourceRepository: "https://github.com/jussray/solcontinuity",
  license: "Apache-2.0",
  targets: [
    { id: "settlement-contract", kind: "contract", address: "0x0000000000000000000000000000000000000001" }
  ],
  routes: [
    { id: "provider-a", provider: "Operator A", url: "https://a.example.org" },
    { id: "provider-b", provider: "Operator B", url: "https://b.example.org" },
    { id: "provider-c", provider: "Operator C", url: "https://c.example.org" }
  ],
  frontend: {
    primaryUrl: "https://app.example.org",
    recoveryUrl: "https://recovery.example.org",
    selfHostingGuide: "https://docs.example.org/self-host"
  },
  dependencies: [
    { name: "Evidence storage", kind: "storage", required: true, replacement: "Portable evidence bundle" }
  ],
  verification: { minimumRouteAgreement: 2, publishEvidence: true }
};

const sampleProviders = [
  { endpoint_id: "provider-a", operator: "Operator A", healthy: true, latency_ms: 175, agrees_with_majority: true },
  { endpoint_id: "provider-b", operator: "Operator B", healthy: true, latency_ms: 240, agrees_with_majority: true },
  { endpoint_id: "provider-c", operator: "Operator C", healthy: false, latency_ms: 1600, agrees_with_majority: false }
];

function activateTab(name) {
  tabs.forEach((button) => button.setAttribute("aria-selected", String(button.dataset.tab === name)));
  panels.forEach((panel) => panel.classList.toggle("hidden", panel.dataset.panel !== name));
  announcement.textContent = `Showing ${name}.`;
}

function setProofGate(key, value) {
  const [input, state] = proofGateElements[key] || [];
  if (!input || !state) return;

  input.checked = value === true;
  input.indeterminate = value == null;
  input.dataset.state = value === true ? "verified" : value === false ? "not-verified" : "unknown";
  state.textContent = value === true ? "VERIFIED" : value === false ? "NOT VERIFIED" : "UNKNOWN";
}

function applyProofGates(gates = {}) {
  let verified = 0;
  let notVerified = 0;
  let unknown = 0;

  Object.keys(proofGateElements).forEach((key) => {
    const value = Object.prototype.hasOwnProperty.call(gates, key) ? gates[key] : null;
    setProofGate(key, value);
    if (value === true) verified += 1;
    else if (value === false) notVerified += 1;
    else unknown += 1;
  });

  const pieces = [];
  if (verified) pieces.push(`${verified} verified`);
  if (notVerified) pieces.push(`${notVerified} not verified`);
  if (unknown) pieces.push(`${unknown} UNKNOWN`);
  proofGateSummary.textContent = `${pieces.join(" · ")}. Only attached current evidence may verify a gate.`;
}

function providerName(endpoint) {
  if (endpoint.provider) return String(endpoint.provider).trim().toLowerCase();
  try {
    return new URL(endpoint.url).hostname.toLowerCase();
  } catch {
    return "invalid-provider";
  }
}

function localAudit(manifest) {
  const findings = [];
  const routes = Array.isArray(manifest.routes)
    ? manifest.routes
    : Array.isArray(manifest.rpcEndpoints)
      ? manifest.rpcEndpoints
      : [];
  const providers = new Set(routes.map(providerName));
  const minimumAgreement = manifest.verification?.minimumRouteAgreement ?? manifest.verification?.minimumRpcAgreement ?? 0;
  const targets = Array.isArray(manifest.targets)
    ? manifest.targets
    : Array.isArray(manifest.programAddresses)
      ? manifest.programAddresses.map((address, index) => ({ id: `program-${index + 1}`, kind: "program", address }))
      : [];

  if (routes.length < 3) findings.push("HIGH: fewer than three independent routes");
  if (providers.size < 2) findings.push("CRITICAL: route provider concentration");
  if (!targets.length) findings.push("MEDIUM: no continuity targets declared");
  if (!manifest.frontend?.recoveryUrl) findings.push("HIGH: no recovery frontend");
  if (!manifest.frontend?.selfHostingGuide) findings.push("MEDIUM: no self-hosting guide");
  if (minimumAgreement < 2) findings.push("HIGH: single-source verification allowed");
  if (minimumAgreement > routes.length) findings.push("CRITICAL: impossible route agreement threshold");
  const irreplaceable = (manifest.dependencies || []).filter((item) => item.required && !item.replacement);
  if (irreplaceable.length) findings.push(`CRITICAL: ${irreplaceable.length} required dependency path(s) lack replacements`);
  const score = Math.max(0, 100 - findings.reduce((total, item) => total + (item.startsWith("CRITICAL") ? 30 : item.startsWith("HIGH") ? 20 : 10), 0));
  return { score, findingCount: findings.length, findings: findings.length ? findings : ["PASS: no modeled continuity findings"], source: "offline-browser-model" };
}

function localProviderScore(observations) {
  if (!observations.length) return { score: 0, flags: ["NO_PROVIDER_EVIDENCE"], source: "offline-browser-model" };
  const healthy = observations.filter((item) => item.healthy);
  const operators = new Set(healthy.map((item) => item.operator.trim().toLowerCase()));
  const availability = healthy.length / observations.length;
  const diversity = Math.min(1, operators.size / 2);
  const sortedLatencies = healthy.map((item) => item.latency_ms).sort((a, b) => a - b);
  const p95 = sortedLatencies[Math.max(0, Math.ceil(sortedLatencies.length * 0.95) - 1)] || 10000;
  const latency = Math.max(0, Math.min(1, 1 - p95 / 1500));
  const agreement = healthy.length ? healthy.filter((item) => item.agrees_with_majority).length / healthy.length : 0;
  const score = Math.round((availability * 0.4 + diversity * 0.3 + latency * 0.15 + agreement * 0.15) * 100);
  const flags = [];
  if (availability < 0.67) flags.push("LOW_AVAILABILITY");
  if (operators.size < 2) flags.push("OPERATOR_CONCENTRATION");
  if (latency < 0.35) flags.push("HIGH_P95_LATENCY");
  if (agreement < 0.67) flags.push("RESPONSE_DISAGREEMENT");
  return { score, dimensions: { availability, operatorDiversity: diversity, latency, agreement }, flags, source: "offline-browser-model" };
}

function canUseApi() {
  return location.protocol === "http:" || location.protocol === "https:";
}

async function apiRequest(path, options) {
  if (!canUseApi()) throw new Error("API unavailable in static artifact mode.");
  const requestedEpoch = sessionEpoch;
  const response = await fetch(path, options);
  const payload = await response.json();
  if (requestedEpoch !== sessionEpoch) throw new Error("Session changed. Try again after signing in.");
  if (!response.ok) {
    if (response.status === 401) document.dispatchEvent(new Event("sol-session-required"));
    const error = new Error(payload.message || payload.error || `HTTP ${response.status}`);
    error.payload = payload;
    throw error;
  }
  return payload;
}

function textElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function formatTime(value) {
  if (!value) return "Unknown time";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleString();
}

const EVIDENCE_STALE_AFTER_MS = 24 * 60 * 60 * 1000;
const EVIDENCE_FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

function evidenceFreshness(value, now = Date.now()) {
  if (!value) return { state: "unknown", label: "UNKNOWN · timestamp unavailable" };
  const parsed = new Date(value);
  const generatedAt = parsed.getTime();
  if (Number.isNaN(generatedAt)) return { state: "unknown", label: "UNKNOWN · invalid timestamp" };

  const ageMs = now - generatedAt;
  if (ageMs < -EVIDENCE_FUTURE_TOLERANCE_MS) {
    return { state: "unknown", label: "UNKNOWN · timestamp is in the future" };
  }

  const normalizedAgeMs = Math.max(0, ageMs);
  const ageHours = Math.floor(normalizedAgeMs / (60 * 60 * 1000));
  const ageLabel = ageHours >= 48 ? `${Math.floor(ageHours / 24)}d old` : `${ageHours}h old`;
  if (normalizedAgeMs > EVIDENCE_STALE_AFTER_MS) {
    return { state: "stale", label: `STALE · ${ageLabel} · historical receipt only` };
  }
  return { state: "recent", label: `RECENT · ${ageLabel}` };
}

function renderEvidenceRecord(record) {
  const card = document.createElement("article");
  card.className = "evidence-card";
  const freshness = evidenceFreshness(record.generatedAt);
  card.dataset.freshness = freshness.state;

  const header = document.createElement("div");
  header.className = "evidence-card-header";
  const titleGroup = document.createElement("div");
  titleGroup.append(
    textElement("span", `status-pill status-${record.status === "passed" ? "passed" : "neutral"}`, record.status || "unknown"),
    textElement("h3", "", record.transaction?.kind === "memo" ? "Signed Memo transaction" : "Blockchain evidence")
  );
  header.append(titleGroup, textElement("time", "evidence-time", formatTime(record.generatedAt)));
  card.append(header);

  const assessment = record.assessment;
  const metrics = document.createElement("dl");
  metrics.className = "evidence-grid";
  const rows = [
    ["Network", record.network || "unknown"],
    ["Freshness", freshness.label],
    ["Assessment", assessment ? `${assessment.verdict} · ${assessment.score}/100` : record.assessmentError || "not scored"],
    ["Confirmed by", (record.transaction?.verification?.confirmedBy || []).join(", ") || "none"],
    ["Routes attempted", String(record.transaction?.broadcast?.observations?.length || 0)],
    ["Commitment", record.transaction?.verification?.commitment || "unknown"],
    ["Balance", Number.isFinite(record.funding?.balanceLamports) ? `${record.funding.balanceLamports} lamports` : "unknown"]
  ];
  rows.forEach(([label, value]) => {
    const row = document.createElement("div");
    row.append(textElement("dt", "", label), textElement("dd", "", value));
    metrics.append(row);
  });
  card.append(metrics);

  const signatureLabel = textElement("p", "evidence-label", "Transaction signature");
  const signature = textElement("code", "evidence-signature", record.transaction?.signature || "No signature recorded");
  card.append(signatureLabel, signature);

  if (record.transaction?.memo) {
    const details = document.createElement("details");
    details.append(textElement("summary", "", "Evidence memo"), textElement("pre", "", record.transaction.memo));
    card.append(details);
  }

  return card;
}

function renderStaticEvidenceMode() {
  evidenceHistory.replaceChildren();
  evidenceSummary.textContent = "Live adapter evidence requires the SolContinuity API. Static recovery mode makes no live-chain claim.";
  evidenceHistory.append(textElement("div", "evidence-empty", "The recovery console remains usable for platform-neutral audits and provider modeling without claiming current blockchain state."));
}

async function loadEvidenceHistory() {
  const requestEpoch = sessionEpoch;
  if (!canUseApi()) {
    renderStaticEvidenceMode();
    return;
  }

  evidenceSummary.textContent = "Loading sanitized transaction evidence.";
  evidenceHistory.replaceChildren();
  try {
    const payload = await apiRequest("/api/evidence/history?limit=20");
    const records = Array.isArray(payload.records) ? payload.records : [];
    if (!records.length) {
      evidenceSummary.textContent = "No readable evidence artifacts are configured. No live-chain claim is being made.";
      evidenceHistory.append(textElement("div", "evidence-empty", "Configure SOLCONTINUITY_EVIDENCE_PATHS or run the live Devnet evidence workflow."));
      return;
    }
    const freshnessStates = records.map((record) => evidenceFreshness(record.generatedAt).state);
    const staleCount = freshnessStates.filter((state) => state === "stale").length;
    const unknownCount = freshnessStates.filter((state) => state === "unknown").length;
    const freshnessParts = [];
    if (staleCount) freshnessParts.push(`${staleCount} STALE by the 24h console freshness window; historical receipts do not prove current network state.`);
    if (unknownCount) freshnessParts.push(`${unknownCount} freshness UNKNOWN because its timestamp cannot support a current-state claim.`);
    if (!staleCount && !unknownCount) freshnessParts.push("All record timestamps are RECENT within the 24h console freshness window.");
    evidenceSummary.textContent = `${records.length} sanitized evidence record${records.length === 1 ? "" : "s"}. ${freshnessParts.join(" ")} Serialized transaction bytes are never returned.`;
    records.forEach((record) => evidenceHistory.append(renderEvidenceRecord(record)));
    if (Array.isArray(payload.errors) && payload.errors.length) {
      evidenceHistory.append(textElement("p", "evidence-error", `${payload.errors.length} evidence source error(s) were preserved.`));
    }
    announcement.textContent = "Live evidence history refreshed.";
  } catch (error) {
    if (requestEpoch !== sessionEpoch) return;
    evidenceSummary.textContent = `Evidence history unavailable: ${error instanceof Error ? error.message : String(error)}. No live-chain claim is being made.`;
    evidenceHistory.append(textElement("div", "evidence-empty", "The Console failed closed and preserved the truth boundary."));
    announcement.textContent = "Evidence history unavailable; no live claim was made.";
  }
}

function renderFcrReceipt(item) {
  const card = document.createElement("article");
  card.className = "evidence-card";
  const header = document.createElement("div");
  header.className = "evidence-card-header";
  const titleGroup = document.createElement("div");
  titleGroup.append(
    textElement("span", "status-pill status-neutral", item.classification || "UNKNOWN"),
    textElement("h3", "", `FCR legal receipt · ${String(item.claimId || "unknown").slice(0, 12)}`)
  );
  header.append(titleGroup, textElement("time", "evidence-time", formatTime(item.observedAt)));
  card.append(header);
  const metrics = document.createElement("dl");
  metrics.className = "evidence-grid";
  const rows = [
    ["Research status", item.researchStatus || "UNKNOWN"],
    ["Receipt freshness", item.freshness || "UNKNOWN"],
    ["Claim revision", `${item.claimRevision ?? "?"} / current ${item.currentClaimRevision ?? "?"}`],
    ["Evidence ID", item.evidenceId || "unknown"],
    ["Source fingerprint", typeof item.fingerprint === "string" ? item.fingerprint.slice(0, 16) : "unavailable"],
    ["Classification reason", item.reason || "current context receipt"]
  ];
  rows.forEach(([label, value]) => {
    const row = document.createElement("div");
    row.append(textElement("dt", "", label), textElement("dd", "", String(value)));
    metrics.append(row);
  });
  card.append(metrics);
  card.append(textElement("p", "muted", "World evidence only. Not project truth verification, compliance verification, or action authority."));
  return card;
}

async function loadFcrEvidence() {
  const requestEpoch = sessionEpoch;
  if (!canUseApi()) {
    fcrEvidenceSummary.textContent = "UNKNOWN · FCR evidence requires the authenticated SolContinuity API.";
    fcrEvidenceHistory.replaceChildren();
    return;
  }
  fcrEvidenceSummary.textContent = "Checking the dedicated FCR read-only bridge.";
  fcrEvidenceHistory.replaceChildren();
  try {
    const payload = await apiRequest("/api/fcr/legal-evidence");
    if (requestEpoch !== sessionEpoch) return;
    const receipts = Array.isArray(payload.receipts) ? payload.receipts : [];
    const state = ["INFERRED", "UNKNOWN", "BLOCKED"].includes(payload.state) ? payload.state : "UNKNOWN";
    const rejected = Number.isSafeInteger(payload.rejectedCount) ? payload.rejectedCount : 0;
    fcrEvidenceSummary.textContent = state === "INFERRED"
      ? `${receipts.length} minimized FCR receipt(s) read. Classification: INFERRED. No project-truth or action-authority claim is made.`
      : state === "BLOCKED"
        ? `BLOCKED · ${rejected} receipt or scope validation issue(s). No legal evidence is promoted.`
        : "UNKNOWN · No fresh, revision-current FCR world evidence is available.";
    receipts.forEach((item) => fcrEvidenceHistory.append(renderFcrReceipt(item)));
    if (rejected > 0) {
      fcrEvidenceHistory.append(textElement("p", "evidence-error", `${rejected} malformed or rejected FCR receipt(s) were withheld.`));
    }
    if (!receipts.length && rejected === 0) {
      fcrEvidenceHistory.append(textElement("div", "evidence-empty", "No pending TruthWeaver context receipts are attached to SolContinuity claims in FCR."));
    }
    announcement.textContent = "FCR world evidence read completed.";
  } catch (error) {
    if (requestEpoch !== sessionEpoch) return;
    const message = error instanceof Error ? error.message : String(error);
    const notConfigured = message.includes("FCR_READ_CREDENTIAL_NOT_CONFIGURED");
    fcrEvidenceSummary.textContent = notConfigured
      ? "NOT_CONFIGURED · The dedicated FCR_SOLCONTINUITY_READ_TOKEN is not installed in the SolContinuity server runtime."
      : `BLOCKED · FCR bridge read failed: ${message}. No project-truth claim is made.`;
    fcrEvidenceHistory.append(textElement("div", "evidence-empty", "The FCR bridge failed closed. Existing local evidence history remains separate."));
    announcement.textContent = "FCR evidence unavailable; no project-truth claim was made.";
  }
}

async function refreshOverview() {
  const requestEpoch = sessionEpoch;
  if (!canUseApi()) {
    apiStatus.textContent = "Offline";
    analyticsStatus.textContent = "Offline";
    evidenceMode.textContent = "Evidence mode: static artifact";
    evidenceMode.classList.add("neutral");
    overviewEvidence.textContent = "Evidence: Static artifact mode. The console is interactive, but no backend or live-chain claim is being made.";
    applyProofGates();
    return;
  }

  try {
    const payload = await apiRequest("/api/overview");
    const liveDevnetVerified = payload.proofGates?.liveDevnet === true;
    apiStatus.textContent = "Connected";
    analyticsStatus.textContent = payload.analyticsConfigured ? "Configured" : "Not configured";
    evidenceMode.textContent = liveDevnetVerified ? "Evidence mode: live proof loaded" : "Evidence mode: backend connected";
    evidenceMode.classList.toggle("neutral", !liveDevnetVerified);
    overviewEvidence.textContent = `Evidence: ${payload.manifest} audit score ${payload.audit.score}/100. Boundary: ${payload.boundary}. Live Devnet proof: ${liveDevnetVerified ? "verified artifact loaded" : "not currently loaded"}.`;
    applyProofGates(payload.proofGates || {});
    announcement.textContent = "Backend evidence refreshed.";
  } catch (error) {
    if (requestEpoch !== sessionEpoch) return;
    apiStatus.textContent = "Unavailable";
    analyticsStatus.textContent = "Unknown";
    evidenceMode.textContent = "Evidence mode: backend unavailable";
    evidenceMode.classList.add("neutral");
    overviewEvidence.textContent = `Evidence unavailable: ${error instanceof Error ? error.message : String(error)}`;
    applyProofGates();
    announcement.textContent = "Backend evidence unavailable; no live claim was made.";
  }
}

async function runAudit() {
  const requestEpoch = sessionEpoch;
  let manifest;
  try {
    manifest = JSON.parse(editor.value);
  } catch (error) {
    auditOutput.textContent = `INVALID JSON: ${error instanceof Error ? error.message : String(error)}`;
    announcement.textContent = "Audit blocked by invalid JSON.";
    return;
  }

  if (!canUseApi()) {
    const report = localAudit(manifest);
    auditOutput.textContent = JSON.stringify(report, null, 2);
    announcement.textContent = `Offline audit complete. Score ${report.score}. Source ${report.source}.`;
    return;
  }

  try {
    const report = await apiRequest("/api/audit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(manifest)
    });
    report.source = "solcontinuity-node-api";
    auditOutput.textContent = JSON.stringify(report, null, 2);
    announcement.textContent = `Audit complete. Score ${report.score}. Source ${report.source}.`;
  } catch (error) {
    if (requestEpoch !== sessionEpoch) return;
    auditOutput.textContent = `BACKEND ERROR: ${error instanceof Error ? error.message : String(error)}`;
    announcement.textContent = "Audit backend failed; no offline result was substituted.";
  }
}

function renderProviderSamples() {
  providerSamplesRoot.replaceChildren();
  sampleProviders.forEach((item) => {
    const card = document.createElement("article");
    card.className = "provider-card";
    const heading = document.createElement("div");
    heading.append(textElement("strong", "", item.endpoint_id), textElement("span", "", item.operator));
    const list = document.createElement("dl");
    [["Health", item.healthy ? "Healthy" : "Failed"], ["Latency", `${item.latency_ms} ms`], ["Agreement", item.agrees_with_majority ? "Yes" : "No"]].forEach(([label, value]) => {
      const row = document.createElement("div");
      row.append(textElement("dt", "", label), textElement("dd", "", value));
      list.append(row);
    });
    card.append(heading, list);
    providerSamplesRoot.append(card);
  });
}

async function runProviderScore() {
  const requestEpoch = sessionEpoch;
  if (!canUseApi()) {
    const report = localProviderScore(sampleProviders);
    providerOutput.textContent = JSON.stringify(report, null, 2);
    announcement.textContent = `Offline provider evidence scored ${report.score}. Source ${report.source}.`;
    return;
  }

  try {
    const report = await apiRequest("/api/provider-score", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ observations: sampleProviders })
    });
    report.source = "solcontinuity-python-analytics";
    providerOutput.textContent = JSON.stringify(report, null, 2);
    announcement.textContent = `Provider evidence scored ${report.score}. Source ${report.source}.`;
  } catch (error) {
    if (requestEpoch !== sessionEpoch) return;
    providerOutput.textContent = `BACKEND ERROR: ${error instanceof Error ? error.message : String(error)}`;
    announcement.textContent = "Provider analytics failed; no offline score was substituted.";
  }
}

function resetManifest() {
  editor.value = JSON.stringify(sampleManifest, null, 2);
  auditOutput.textContent = "Ready to audit.";
}

tabs.forEach((button) => button.addEventListener("click", () => activateTab(button.dataset.tab)));
document.getElementById("reset-manifest").addEventListener("click", resetManifest);
document.getElementById("run-audit").addEventListener("click", runAudit);
document.getElementById("run-provider-score").addEventListener("click", runProviderScore);
document.getElementById("refresh-evidence").addEventListener("click", async () => {
  await Promise.all([refreshOverview(), loadEvidenceHistory(), loadFcrEvidence()]);
});
document.getElementById("refresh-fcr-evidence").addEventListener("click", loadFcrEvidence);
document.getElementById("refresh-history").addEventListener("click", loadEvidenceHistory);
function clearSessionResults() {
  sessionEpoch += 1;
  auditOutput.textContent = "Ready to audit.";
  providerOutput.textContent = "Ready to score provider evidence.";
  applyProofGates();
  apiStatus.textContent = "Unavailable";
  analyticsStatus.textContent = "Unknown";
  evidenceMode.textContent = "Evidence mode: sign in required";
  evidenceMode.classList.add("neutral");
}
document.addEventListener("sol-session-required", () => {
  clearSessionResults();
  overviewEvidence.textContent = "Sign in to load protected Console evidence.";
  evidenceSummary.textContent = "Sign in to load protected evidence history.";
  evidenceHistory.replaceChildren();
  fcrEvidenceSummary.textContent = "Sign in to load protected FCR evidence.";
  fcrEvidenceHistory.replaceChildren();
});
document.addEventListener("sol-session-changed", () => {
  clearSessionResults();
  void Promise.all([refreshOverview(), loadEvidenceHistory(), loadFcrEvidence()]);
});

renderProviderSamples();
resetManifest();
activateTab("overview");
applyProofGates();
refreshOverview();
loadEvidenceHistory();
loadFcrEvidence();
