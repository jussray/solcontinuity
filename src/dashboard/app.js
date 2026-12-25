const tabs = Array.from(document.querySelectorAll("[data-tab]"));
const panels = Array.from(document.querySelectorAll("[data-panel]"));
const announcement = document.getElementById("announcement");
const editor = document.getElementById("manifest-editor");
const auditOutput = document.getElementById("audit-output");
const providerOutput = document.getElementById("provider-output");
const localAuditOutput = document.getElementById("local-audit-output");
const localProviderOutput = document.getElementById("local-provider-output");
const providerSamplesRoot = document.getElementById("provider-samples");
const apiStatus = document.getElementById("api-status");
const analyticsStatus = document.getElementById("analytics-status");
const evidenceMode = document.getElementById("evidence-mode");
const overviewEvidence = document.getElementById("overview-evidence");
const evidenceSummary = document.getElementById("evidence-summary");
const evidenceHistory = document.getElementById("evidence-history");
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

// Validate before producing even an unverified local score. The Node parser
// is authoritative; this browser-only subset rejects malformed optional fields
// rather than silently dropping them. Do not echo user input or fetch any URL.
function validateLocalManifest(m) {
  const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const nonempty = (v) => typeof v === "string" && v.trim() !== "";
  const httpUrl = (v) => {
    if (typeof v !== "string") return false;
    try { return ["http:", "https:"].includes(new URL(v).protocol); }
    catch { return false; }
  };
  const requireShape = (ok) => { if (!ok) throw new Error("LOCAL_MODEL_INPUT_INVALID"); };
  requireShape(record(m));
  requireShape(m.schemaVersion === "1.0" && nonempty(m.name) && nonempty(m.description) &&
    httpUrl(m.sourceRepository) && nonempty(m.license));
  const legacy = typeof m.network === "string" || Array.isArray(m.programAddresses) || Array.isArray(m.rpcEndpoints);
  requireShape(m.platform === undefined ? legacy : nonempty(m.platform));
  requireShape(m.environment === undefined ? nonempty(m.network) : nonempty(m.environment));
  requireShape(m.network === undefined || nonempty(m.network));
  const routeValid = (r) => record(r) && nonempty(r.id) && httpUrl(r.url) &&
    (r.provider === undefined || nonempty(r.provider)) &&
    (r.timeoutMs === undefined || (typeof r.timeoutMs === "number" && Number.isFinite(r.timeoutMs) && r.timeoutMs > 0)) &&
    (r.headers === undefined || (record(r.headers) && Object.values(r.headers).every(v => typeof v === "string")));
  for (const routes of [m.routes, m.rpcEndpoints]) {
    requireShape(routes === undefined || (Array.isArray(routes) && routes.every(routeValid)));
  }
  const routes = m.routes ?? m.rpcEndpoints;
  requireShape(Array.isArray(routes) && routes.length > 0);
  if (m.routes && m.rpcEndpoints) {
    requireShape(m.routes.length === m.rpcEndpoints.length &&
      m.routes.every((r, i) => r.id === m.rpcEndpoints[i].id && r.url === m.rpcEndpoints[i].url &&
        (r.provider ?? "") === (m.rpcEndpoints[i].provider ?? "")));
  }
  // Duplicate route identities cannot count as independent modeled paths.
  requireShape(new Set(routes.map(r => r.id.trim())).size === routes.length &&
    new Set(routes.map(r => new URL(r.url).href)).size === routes.length);
  requireShape(m.programAddresses === undefined ||
    (Array.isArray(m.programAddresses) && m.programAddresses.every(nonempty)));
  requireShape(m.targets === undefined || (Array.isArray(m.targets) && m.targets.every(t =>
    record(t) && nonempty(t.id) && ["program", "contract", "service", "resource", "other"].includes(t.kind) &&
    (t.address === undefined || nonempty(t.address)) && (t.url === undefined || httpUrl(t.url)) &&
    (t.address !== undefined || t.url !== undefined))));
  requireShape(record(m.frontend) && httpUrl(m.frontend.primaryUrl) &&
    (m.frontend.recoveryUrl === undefined || httpUrl(m.frontend.recoveryUrl)) &&
    (m.frontend.selfHostingGuide === undefined || httpUrl(m.frontend.selfHostingGuide)));
  requireShape(Array.isArray(m.dependencies) && m.dependencies.every(d => record(d) &&
    nonempty(d.name) && ["rpc", "indexer", "api", "storage", "identity", "other"].includes(d.kind) &&
    typeof d.required === "boolean" && (d.replacement === undefined || nonempty(d.replacement))));
  const v = m.verification;
  requireShape(record(v) && typeof v.publishEvidence === "boolean");
  const validThreshold = n => Number.isSafeInteger(n) && n >= 1;
  requireShape(v.minimumRouteAgreement === undefined || validThreshold(v.minimumRouteAgreement));
  requireShape(v.minimumRpcAgreement === undefined || validThreshold(v.minimumRpcAgreement));
  requireShape(validThreshold(v.minimumRouteAgreement ?? v.minimumRpcAgreement));
  requireShape(v.minimumRouteAgreement === undefined || v.minimumRpcAgreement === undefined ||
    v.minimumRouteAgreement === v.minimumRpcAgreement);
  requireShape(v.commitment === undefined || ["processed", "confirmed", "finalized"].includes(v.commitment));
  requireShape((m.platform ?? "solana").trim().toLowerCase() !== "solana" || v.commitment !== undefined);
}

function localAudit(manifest) {
  validateLocalManifest(manifest);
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
  return { score, findingCount: findings.length, findings: findings.length ? findings : ["No modeled continuity findings; not verified evidence"], source: "offline-browser-model" };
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
    try {
      const report = localAudit(manifest);
      auditOutput.textContent = JSON.stringify({ ...report, verification: "unverified-local-model" }, null, 2);
      announcement.textContent = "Offline model complete. Not backend or live evidence.";
    } catch {
      auditOutput.textContent = "Local model unavailable: invalid manifest.";
      announcement.textContent = "Local model blocked by invalid input.";
    }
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

// Explicit local exploration is separate from the connected evidence result.
function renderLocalAuditModel() {
  try {
    const manifest = JSON.parse(editor.value);
    const report = localAudit(manifest);
    localAuditOutput.textContent = JSON.stringify({ ...report, verification: "unverified-local-model" }, null, 2);
    announcement.textContent = "Local model complete. Not backend or live evidence.";
  } catch {
    localAuditOutput.textContent = "Local model unavailable: invalid manifest.";
    announcement.textContent = "Local model blocked by invalid input.";
  }
}

function renderLocalProviderModel() {
  const report = localProviderScore(sampleProviders);
  localProviderOutput.textContent = JSON.stringify({ ...report, verification: "unverified-local-model", observations: "synthetic-samples" }, null, 2);
  announcement.textContent = "Local sample model complete. Not live provider evidence.";
}

function resetManifest() {
  editor.value = JSON.stringify(sampleManifest, null, 2);
  auditOutput.textContent = "Ready to audit.";
  localAuditOutput.textContent = "";
}

tabs.forEach((button) => button.addEventListener("click", () => activateTab(button.dataset.tab)));
document.getElementById("reset-manifest").addEventListener("click", resetManifest);
document.getElementById("run-audit").addEventListener("click", runAudit);
document.getElementById("run-provider-score").addEventListener("click", runProviderScore);
document.getElementById("run-local-audit").addEventListener("click", renderLocalAuditModel);
document.getElementById("run-local-provider-score").addEventListener("click", renderLocalProviderModel);
document.getElementById("refresh-evidence").addEventListener("click", async () => {
  await Promise.all([refreshOverview(), loadEvidenceHistory()]);
});
document.getElementById("refresh-history").addEventListener("click", loadEvidenceHistory);
function clearSessionResults() {
  sessionEpoch += 1;
  auditOutput.textContent = "Ready to audit.";
  providerOutput.textContent = "Ready to score provider evidence.";
  localAuditOutput.textContent = "";
  localProviderOutput.textContent = "";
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
});
document.addEventListener("sol-session-changed", () => {
  clearSessionResults();
  void Promise.all([refreshOverview(), loadEvidenceHistory()]);
});

renderProviderSamples();
resetManifest();
activateTab("overview");
applyProofGates();
refreshOverview();
loadEvidenceHistory();
