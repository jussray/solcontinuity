import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPartnerHealth } from './partner-pilot.mjs';
const expected = { product: 'example', release: 'abc', nowMs: 10000, maxAgeMs: 5000 };
test('rejects stale, wrong release and future observations', () => { for (const r of [{ observedAtMs: 1000 }, { release: 'wrong' }, { observedAtMs: 11000 }]) assert.equal(checkPartnerHealth({ product: 'example', release: 'abc', observedAtMs: 9000, ok: true, ...r }, expected).healthy, false); });
test('fresh matching healthy receipt is advisory only', () => { assert.deepEqual(checkPartnerHealth({ product: 'example', release: 'abc', observedAtMs: 9000, ok: true }, expected), { healthy: true, canFailover: false }); });
