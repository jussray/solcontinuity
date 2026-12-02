import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyPortfolioRelease, type ReleasePhase } from '../src/core/portfolio-release-verification.js';
const expected = { project: 'studio', repo: 'example/studio', head: 'a'.repeat(40), artifact: 'b'.repeat(64) };
const phases = ['local_test', 'ci_check', 'source_inspection', 'deployment_observation', 'runtime_observation'] as const;
const packet = { ...expected, gates: Object.fromEntries(phases.map(phase => [phase, 'pass'])), evidenceTrust: 'adapter_reported_only', authority: 'none', activation: false };
const now = Date.parse('2026-12-02T12:00:00.000Z');
const witness = (phase: ReleasePhase) => ({ ...expected, phase, outcome: 'pass', observedAt: '2026-12-02T11:59:00.000Z', evidence: 'c'.repeat(64) });
test('independent reader matches each phase, without granting authority', async () => {
  const called: ReleasePhase[] = [];
  const result = await verifyPortfolioRelease(expected, packet, async (_, phase) => { called.push(phase); return witness(phase); }, now);
  assert.deepEqual(called, phases);
  assert.equal(result.status, 'observations_matched');
  assert.equal(result.authority, 'none');
  assert.equal(result.activation, false);
});
test('a stale, cross-project or privileged packet never invokes the reader', async () => {
  for (const change of [{ head: 'd'.repeat(40) }, { repo: 'example/other' }, { authority: 'deploy' }, { activation: true }, { extra: 'private' }]) {
    let calls = 0;
    const result = await verifyPortfolioRelease(expected, { ...packet, ...change }, async () => { calls++; }, now);
    assert.equal(result.status, 'blocked');
    assert.equal(calls, 0);
  }
});
test('wrong identity, stale or future time, and failed independent observations block', async () => {
  for (const change of [{ head: 'd'.repeat(40) }, { observedAt: '2026-12-01T11:59:00.000Z' }, { observedAt: '2026-12-02T12:01:00.000Z' }, { outcome: 'fail' }, { evidence: 'fake' }, { extra: 'private' }]) {
    const result = await verifyPortfolioRelease(expected, packet, async (_, phase) => ({ ...witness(phase), ...change }), now);
    assert.equal(result.status, 'blocked');
  }
});
test('provider failure stays blocked and does not expose exception details', async () => {
  const result = await verifyPortfolioRelease(expected, packet, async () => { throw new Error('secret provider error'); }, now);
  assert.equal(result.status, 'blocked');
  assert.doesNotMatch(JSON.stringify(result), /secret/);
});
