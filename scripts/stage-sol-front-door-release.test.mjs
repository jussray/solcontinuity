import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { stageCandidate } from './stage-sol-front-door-release.mjs';
const sha = 'a'.repeat(40);
const base = { repo: 'jussray/solcontinuity', event: 'workflow_dispatch', ref: 'refs/heads/main',
  actor: 'jussray', triggeringActor: 'jussray', approval: 'stage-reviewed-exact-head',
  expected: sha, eventSha: sha, checkout: sha, remoteMain: sha, target: 'jussco-front-door' };
test('independent exact targets use real checked-in Wrangler configs and cannot promote', () => {
  const a = stageCandidate(base);
  const b = stageCandidate({ ...base, target: 'fcr-front-door' });
  assert.equal(a.worker, 'sol-jussco-site');
  assert.equal(b.worker, 'solcontinuity-public-site');
  assert.notEqual(a.sourceSha256, b.sourceSha256);
  for (const r of [a, b]) {
    assert.equal(r.stageOnly, true);
    assert.equal(r.rolloutVerified || r.authorizesPromotion || r.providerMutationPerformed, false);
  }
});
test('rejects non-founder, non-owner rerun, non-main, wrong repository or absent approval', () => {
  for (const changes of [{ actor: 'other' }, { triggeringActor: 'other' }, { ref: 'refs/heads/topic' },
    { repo: 'jussray/PromptOS' }, { approval: '' }, { event: 'push' }]) {
    assert.throws(() => stageCandidate({ ...base, ...changes }), /Founder-only/);
  }
});
test('rejects stale, short and uppercase commit evidence', () => {
  for (const name of ['eventSha', 'checkout', 'remoteMain']) {
    assert.throws(() => stageCandidate({ ...base, [name]: 'b'.repeat(40) }), /Expected SHA/);
  }
  for (const expected of ['a'.repeat(7), 'A'.repeat(40)]) {
    assert.throws(() => stageCandidate({ ...base, expected }), /Expected SHA/);
  }
});
test('rejects combined targets and altered Worker name, route, preview or entrypoint', () => {
  for (const target of ['both', '__proto__', 'constructor']) {
    assert.throws(() => stageCandidate({ ...base, target }), /approved SOL target/);
  }
  const c = JSON.parse(readFileSync('sol-jussco-site/wrangler.jsonc'));
  for (const extra of [{ name: 'foreign' }, { main: '../worker.mjs' }, { preview_urls: true },
    { routes: [...c.routes, { pattern: 'foreign.invalid/*' }] }]) {
    assert.throws(() => stageCandidate(base, () => Buffer.from(JSON.stringify({ ...c, ...extra }))), /scope differs/);
  }
});
test('fingerprints source independently and rejects empty bytes', () => {
  const a = stageCandidate(base);
  const b = stageCandidate(base, path => path.endsWith('worker.mjs') ? Buffer.from('changed') : readFileSync(path));
  assert.equal(a.configSha256, b.configSha256);
  assert.notEqual(a.sourceSha256, b.sourceSha256);
  assert.throws(() => stageCandidate(base, path => path.endsWith('worker.mjs') ? Buffer.alloc(0) : readFileSync(path)), /Empty Worker/);
});
test('standalone candidate requires workers.dev to remain explicitly disabled', () => {
  for (const workersDev of [true, undefined]) {
    const read = path => {
      const bytes = readFileSync(path);
      if (path !== 'sol-jussco-site/wrangler.jsonc') return bytes;
      return Buffer.from(JSON.stringify({ ...JSON.parse(bytes), workers_dev: workersDev }));
    };
    assert.throws(() => stageCandidate(base, read), /workers.dev must be disabled/);
  }
});
