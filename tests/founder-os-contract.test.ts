import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('SolContinuity founder OS modes preserve evidence-only continuity and release authority', () => {
  for (const id of ['superthink','superspeed','makeover']) {
    const skill = readFileSync(`skills/local-sol-${id}/SKILL.md`, 'utf8');
    const metadata = readFileSync(`skills/local-sol-${id}/skill.yaml`, 'utf8');
    assert.match(skill, /## Tiers/);
    assert.match(skill, /## Commands/);
    assert.match(skill, /## Authority and killswitches/);
    assert.match(metadata, /authority: non_authorizing/);
    assert.match(metadata, /operation-stop/);
  }
  const entry = readFileSync('AGENTS_FOUNDER_INTELLIGENCE.md', 'utf8');
  for (const command of ['/superthink','/superspeed','/makeover']) assert.ok(entry.includes(command));
  assert.match(entry, /never expand execution authority/);
  assert.match(entry, /Live Solana Devnet resilience evidence remains a separate founder-gated runtime witness/);
});
