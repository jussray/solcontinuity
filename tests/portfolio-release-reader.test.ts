import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createSignedReleaseReader } from '../src/core/portfolio-release-reader.js';
import { verifyPortfolioRelease, type ReleasePhase } from '../src/core/portfolio-release-verification.js';
const phases = ['local_test', 'ci_check', 'source_inspection', 'deployment_observation', 'runtime_observation'] as const;
const identity = { project: 'studio', repo: 'example/studio', head: 'a'.repeat(40), artifact: 'b'.repeat(64) };
const now = Date.parse('2026-12-02T12:00:00.000Z');
const packet = { ...identity, gates: Object.fromEntries(phases.map(p => [p, 'pass'])), evidenceTrust: 'adapter_reported_only', authority: 'none', activation: false };
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const sources = Object.fromEntries(phases.map(p => [p, { endpoint: 'https://evidence.example/' + p, publicKey }])) as Record<ReleasePhase, { endpoint: string; publicKey: typeof publicKey }>;
function signed(phase: string, changes: Record<string, unknown> = {}) {
  const payload = JSON.stringify({ ...identity, phase, outcome: 'pass', observedAt: new Date(now).toISOString(), evidence: 'c'.repeat(64), ...changes });
  return { payload, signature: sign(null, Buffer.from(payload), privateKey).toString('base64') };
}
test('signed phase observations match without granting authority', async () => {
  const reader = createSignedReleaseReader(sources, async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get('head'), identity.head);
    assert.equal(init?.method, 'GET');
    assert.equal(init?.redirect, 'error');
    return Response.json(signed(url.pathname.slice(1)));
  });
  const result = await verifyPortfolioRelease(identity, packet, reader, now);
  assert.equal(result.status, 'observations_matched');
  assert.equal(result.activation, false);
  assert.equal(result.authority, 'none');
});
test('bad signature, stale signed witness, and provider errors block', async () => {
  for (const response of [
    () => Response.json({ ...signed('local_test'), signature: 'A'.repeat(88) }),
    () => Response.json(signed('local_test', { observedAt: '2026-12-01T12:00:00.000Z' })),
    () => new Response('private failure', { status: 503 }),
    () => new Response('x'.repeat(16385)),
  ]) {
    const reader = createSignedReleaseReader(sources, async () => response());
    assert.equal((await verifyPortfolioRelease(identity, packet, reader, now)).status, 'blocked');
  }
});
test('insecure provider endpoints are rejected before requests', () => {
  assert.throws(() => createSignedReleaseReader({ ...sources, ci_check: { endpoint: 'http://evidence.example', publicKey } }));
});
