import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/dashboard/session.js', import.meta.url), 'utf8');
const response = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const tick = () => new Promise(resolve => setImmediate(resolve));
function harness(replies, protocol = 'https:') {
  const ids = ['session-form', 'console-token', 'session-login', 'session-logout', 'session-status'];
  const elements = Object.fromEntries(ids.map(id => [id, { hidden: true, disabled: false, value: '', textContent: '', listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; } }]));
  const events = new Map();
  const emitted = [];
  const document = { getElementById: id => elements[id], addEventListener(type, fn) { events.set(type, fn); }, dispatchEvent(event) { emitted.push(event.type); events.get(event.type)?.(event); } };
  Object.defineProperty(document, 'cookie', { get() { throw Error('Cookie access forbidden'); } });
  const calls = [];
  const context = { document, location: { protocol }, Event, fetch: async (url, options) => { calls.push({ url, options }); const next = replies.shift(); if (next instanceof Error) throw next; if (!next) throw Error('Unexpected fetch'); return next; } };
  vm.runInNewContext(source, context);
  return { elements, document, emitted, calls };
}
test('protected console supports server-owned login, clears token, and refreshes existing tools', async () => {
  const h = harness([response(200, { authRequired: true }), response(401), response(204)]);
  await tick();
  assert.equal(h.elements['session-form'].hidden, false);
  h.elements['console-token'].value = 'operator-test-token';
  await h.elements['session-form'].listeners.submit({ preventDefault() {} });
  const call = h.calls.at(-1);
  assert.equal(call.url, '/api/session/login');
  assert.equal(call.options.credentials, 'same-origin');
  assert.equal(JSON.parse(call.options.body).token, 'operator-test-token');
  assert.equal(h.elements['console-token'].value, '');
  assert.equal(h.elements['session-logout'].hidden, false);
  assert.equal(h.emitted.at(-1), 'sol-session-changed');
});
test('invalid token and throttling never announce successful sign-in or refresh data', async () => {
  for (const status of [401, 429, 503]) {
    const h = harness([response(200, { authRequired: true }), response(401), response(status)]);
    await tick();
    h.elements['console-token'].value = 'bad-token';
    await h.elements['session-form'].listeners.submit({ preventDefault() {} });
    assert.equal(h.elements['console-token'].value, '');
    assert.equal(h.elements['session-logout'].hidden, true);
    assert.equal(h.emitted.includes('sol-session-changed'), false);
    assert.equal(h.elements['session-login'].disabled, false);
  }
});
test('logout confirmation and failure remain distinct', async () => {
  for (const status of [204, 503]) {
    const h = harness([response(200, { authRequired: true }), response(200), response(status)]);
    await tick();
    await h.elements['session-logout'].listeners.click();
    assert.equal(h.calls.at(-1).url, '/api/session/logout');
    assert.equal(h.elements['session-logout'].hidden, status === 204);
    assert.equal(h.emitted.includes('sol-session-changed'), status === 204);
    assert.equal(h.elements['session-logout'].disabled, false);
  }
});
test('expired sessions show sign-in; static and unprotected modes never invent sign-in', async () => {
  const h = harness([response(200, { authRequired: true }), response(200)]);
  await tick();
  h.document.dispatchEvent(new Event('sol-session-required'));
  assert.equal(h.elements['session-form'].hidden, false);
  const offline = harness([], 'file:');
  await tick();
  assert.equal(offline.calls.length, 0);
  assert.match(offline.elements['session-status'].textContent, /Static recovery/);
  const unprotected = harness([response(200, { authRequired: false })]);
  await tick();
  assert.equal(unprotected.elements['session-form'].hidden, true);
  assert.match(unprotected.elements['session-status'].textContent, /not configured/);
});
test('network and malformed health failures never claim authenticated access', async () => {
  for (const next of [new Error('offline'), response(200, {})]) {
    const h = harness([next]);
    await tick();
    assert.equal(h.elements['session-logout'].hidden, true);
    assert.match(h.elements['session-status'].textContent, /No signed-in state/);
  }
});
test('a protected response started before sign-out cannot render afterward', async () => {
  const app = readFileSync(new URL('../src/dashboard/app.js', import.meta.url), 'utf8');
  const start = app.indexOf('async function apiRequest(');
  const end = app.indexOf('function textElement(', start);
  let resolveResponse;
  const pending = new Promise(resolve => { resolveResponse = resolve; });
  const context = vm.createContext({ fetch: () => pending, canUseApi: () => true, document: { dispatchEvent() {} }, Event });
  vm.runInContext(`let sessionEpoch = 0; ${app.slice(start, end)}; globalThis.request = apiRequest; globalThis.endSession = () => { sessionEpoch += 1; };`, context);
  const result = context.request('/api/audit');
  context.endSession();
  resolveResponse(response(200, { privateResult: 'must not render' }));
  await assert.rejects(result, /Session changed/);
});
test('a stale initial access probe cannot override successful sign-in or sign-out', async () => {
  for (const signOut of [false, true]) {
    let resolveProbe;
    const probe = new Promise(resolve => { resolveProbe = resolve; });
    const h = harness([response(200, { authRequired: true }), probe, response(204), response(204)]);
    await tick();
    h.document.dispatchEvent(new Event('sol-session-required'));
    h.elements['console-token'].value = 'test-token';
    await h.elements['session-form'].listeners.submit({ preventDefault() {} });
    if (signOut) await h.elements['session-logout'].listeners.click();
    const message = h.elements['session-status'].textContent;
    resolveProbe(response(signOut ? 200 : 401));
    await tick();
    assert.equal(h.elements['session-status'].textContent, message);
    assert.equal(h.elements['session-logout'].hidden, signOut);
  }
});
test('server-discovered expiry clears rendered results and invalidates an older protected response', async () => {
  const app = readFileSync(new URL('../src/dashboard/app.js', import.meta.url), 'utf8');
  const request = app.slice(app.indexOf('async function apiRequest('), app.indexOf('function textElement('));
  const cleanupStart = app.indexOf('function clearSessionResults(');
  const listenerStart = app.indexOf('document.addEventListener("sol-session-changed"');
  const sessionCode = app.slice(cleanupStart >= 0 ? cleanupStart : listenerStart, app.indexOf('\nrenderProviderSamples();'));
  const listeners = new Map();
  const document = { addEventListener: (type, fn) => listeners.set(type, fn), dispatchEvent: event => listeners.get(event.type)?.(event) };
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const context = vm.createContext({ fetch: () => pending, canUseApi: () => true, document, Event,
    apiStatus: { textContent: 'Connected' }, analyticsStatus: { textContent: 'Configured' },
    evidenceMode: { textContent: 'Evidence mode: live proof loaded', classList: { add() {} } },
    auditOutput: { textContent: 'protected prior audit' }, providerOutput: { textContent: 'protected prior score' },
    localAuditOutput: { textContent: 'previous local model' }, localProviderOutput: { textContent: 'previous local score' },
    overviewEvidence: { textContent: 'protected overview' }, evidenceSummary: { textContent: 'protected evidence' },
    evidenceHistory: { replaceChildren() {} }, applyProofGates() {}, refreshOverview: async () => {}, loadEvidenceHistory: async () => {} });
  vm.runInContext(`let sessionEpoch = 0; ${request}; ${sessionCode}; globalThis.request = apiRequest;`, context);
  const result = context.request('/api/audit');
  document.dispatchEvent(new Event('sol-session-required'));
  finish(response(200, { protectedResult: 'must not render' }));
  await assert.rejects(result, /Session changed/);
  assert.equal(context.apiStatus.textContent, 'Unavailable');
  assert.equal(context.analyticsStatus.textContent, 'Unknown');
  assert.equal(context.evidenceMode.textContent, 'Evidence mode: sign in required');
  assert.equal(context.auditOutput.textContent, 'Ready to audit.');
  assert.equal(context.providerOutput.textContent, 'Ready to score provider evidence.');
  assert.equal(context.localAuditOutput.textContent, '');
  assert.equal(context.localProviderOutput.textContent, '');
  assert.equal(context.overviewEvidence.textContent.includes('protected overview'), false);
});
test('superseded overview and history failures cannot overwrite refreshed session state', async () => {
  const app = readFileSync(new URL('../src/dashboard/app.js', import.meta.url), 'utf8');
  const functions = app.slice(app.indexOf('async function loadEvidenceHistory()'), app.indexOf('async function runAudit()'));
  for (const name of ['refreshOverview', 'loadEvidenceHistory']) {
    let rejectOld;
    const old = new Promise((_, reject) => { rejectOld = reject; });
    let calls = 0;
    const element = () => ({ textContent: '', classList: { add() {}, toggle() {} }, replaceChildren() {}, append() {} });
    const context = vm.createContext({ canUseApi: () => true, apiRequest: () => ++calls === 1 ? old : Promise.resolve(name === 'refreshOverview' ? { analyticsConfigured: true, proofGates: {}, manifest: 'ok', audit: { score: 100 }, boundary: 'protected' } : { records: [] }), apiStatus: element(), analyticsStatus: element(), evidenceMode: element(), overviewEvidence: element(), evidenceSummary: element(), evidenceHistory: element(), announcement: element(), applyProofGates() {}, textElement: element, renderStaticEvidenceMode() {} });
    vm.runInContext(`let sessionEpoch = 0; ${functions}; globalThis.run = ${name}; globalThis.nextSession = () => { sessionEpoch += 1; };`, context);
    const stale = context.run();
    context.nextSession();
    await context.run();
    rejectOld(new Error('old request failed'));
    await stale;
    if (name === 'refreshOverview') assert.equal(context.apiStatus.textContent, 'Connected');
    else assert.match(context.evidenceSummary.textContent, /No readable evidence/);
  }
});

test('explicit local models remain usable after network loss without substituting or calling the connected API', async () => {
  const app = readFileSync(new URL('../src/dashboard/app.js', import.meta.url), 'utf8');
  const logic = [
    app.slice(app.indexOf('function providerName('), app.indexOf('function textElement(')),
    app.slice(app.indexOf('async function runAudit()'), app.indexOf('function renderProviderSamples()')),
    app.slice(app.indexOf('async function runProviderScore()'), app.indexOf('function resetManifest()')),
  ].join('\n');
  const element = () => ({ textContent: '' });
  const sample = {
    schemaVersion: '1.0', name: 'Synthetic', description: 'Synthetic model', platform: 'evm',
    environment: 'test', sourceRepository: 'https://repo.example', license: 'Apache-2.0',
    routes: [{ id: 'a', provider: 'A', url: 'https://a.example' },
      { id: 'b', provider: 'B', url: 'https://b.example' },
      { id: 'c', provider: 'C', url: 'https://c.example' }],
    targets: [{ id: 'target', kind: 'service', url: 'https://target.example' }],
    frontend: { primaryUrl: 'https://app.example', recoveryUrl: 'https://recovery.example', selfHostingGuide: 'https://guide.example' },
    dependencies: [], verification: { minimumRouteAgreement: 2, publishEvidence: false }
  };
  let online = false, calls = 0;
  const context = vm.createContext({
    URL, location: { protocol: 'https:' }, Event, document: { dispatchEvent() {} },
    editor: { value: JSON.stringify(sample) }, sampleProviders: [],
    auditOutput: element(), providerOutput: element(), localAuditOutput: element(),
    localProviderOutput: element(), announcement: element(),
    fetch: async () => {
      calls += 1;
      if (!online) throw new Error('synthetic network loss');
      return new Response(JSON.stringify({ score: 60 }));
    },
  });
  vm.runInContext(`let sessionEpoch = 0; ${logic}; globalThis.onlineAudit = runAudit; globalThis.onlineScore = runProviderScore; globalThis.localAuditModel = renderLocalAuditModel; globalThis.localScoreModel = renderLocalProviderModel;`, context);
  await context.onlineAudit();
  await context.onlineScore();
  assert.match(context.auditOutput.textContent, /BACKEND ERROR/);
  assert.match(context.providerOutput.textContent, /BACKEND ERROR/);
  const before = calls;
  context.localAuditModel();
  context.localScoreModel();
  assert.match(context.localAuditOutput.textContent, /unverified-local-model/);
  assert.match(context.localProviderOutput.textContent, /synthetic-samples/);
  assert.match(context.auditOutput.textContent, /BACKEND ERROR/);
  assert.match(context.providerOutput.textContent, /BACKEND ERROR/);
  assert.equal(calls, before);
  assert.equal(JSON.parse(context.localAuditOutput.textContent).score, 100);
  const malformed = [
    null,
    { routes: [{provider:'a'}, {provider:'b'}, {provider:'c'}], targets:[{}],
      frontend:{recoveryUrl:true,selfHostingGuide:true},
      verification:{minimumRouteAgreement:'garbage'}, dependencies:[] },
    { ...sample, routes: sample.routes.map(({ id, provider }) => ({ id, provider })) },
    { ...sample, routes: [sample.routes[0], sample.routes[0], sample.routes[2]] },
    { ...sample, routes: sample.routes.map(r => ({...r, provider: true})) },
    { ...sample, targets: [{}] },
    { ...sample, frontend: {...sample.frontend, recoveryUrl: true} },
    { ...sample, verification: {...sample.verification, minimumRouteAgreement: 'garbage'} },
    { ...sample, verification: {...sample.verification, minimumRouteAgreement: 0} },
    { ...sample, verification: {...sample.verification, minimumRpcAgreement: 3} },
    { ...sample, dependencies: [{name:'essential', kind:'storage', required:'yes'}] },
    { ...sample, dependencies: [{name:'essential', kind:'storage', required:true, replacement:true}] },
    { ...sample, rpcEndpoints: [sample.routes[0]] },
    { ...sample, platform: 'solana' },
  ];
  for (const manifest of malformed) {
    context.editor.value = JSON.stringify(manifest);
    const callsBeforeLocal = calls;
    context.localAuditModel();
    assert.equal(calls, callsBeforeLocal);
    assert.equal(context.localAuditOutput.textContent, 'Local model unavailable: invalid manifest.');
    assert.doesNotMatch(context.localAuditOutput.textContent, /score|PASS/);
    assert.match(context.auditOutput.textContent, /BACKEND ERROR/);
    context.location.protocol = 'file:';
    await context.onlineAudit();
    assert.equal(calls, callsBeforeLocal);
    assert.equal(context.auditOutput.textContent, 'Local model unavailable: invalid manifest.');
    context.location.protocol = 'https:';
    await context.onlineAudit();
    assert.match(context.auditOutput.textContent, /BACKEND ERROR/);
  }
  const afterMalformed = calls;
  // The legacy Solana aliases remain valid; a declared impossible threshold is
  // a modeled risk, not a malformed manifest or verified outcome.
  const { routes, targets, platform, environment, ...legacyBase } = sample;
  context.editor.value = JSON.stringify({...legacyBase, network:'devnet',
    rpcEndpoints: routes, programAddresses: ['synthetic-address'],
    verification: {minimumRpcAgreement: 4, publishEvidence: false, commitment:'confirmed'}});
  context.localAuditModel();
  const legacyReport = JSON.parse(context.localAuditOutput.textContent);
  assert.ok(legacyReport.score < 100);
  assert.ok(legacyReport.findings.some(f => f.includes('impossible route agreement')));
  assert.equal(calls, afterMalformed);
  context.editor.value = JSON.stringify(sample);
  online = true;
  await context.onlineAudit();
  await context.onlineScore();
  assert.match(context.auditOutput.textContent, /solcontinuity-node-api/);
  assert.match(context.providerOutput.textContent, /solcontinuity-python-analytics/);
  assert.match(context.localProviderOutput.textContent, /unverified-local-model/);
  assert.equal(calls, afterMalformed + 2);
});
