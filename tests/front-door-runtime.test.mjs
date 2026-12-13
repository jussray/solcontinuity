import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../front-door/worker.mjs';

const origin = 'https://sol.foundercontrolroom.org';

test('public runtime health is scoped metadata without execution authority', async () => {
  const response = await worker.fetch(new Request(`${origin}/api/health`));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /application\/json/);
  const body = await response.json();
  assert.equal(body.scope, 'public-runtime-metadata');
  assert.equal(body.httpContinuityAdapter, 'metadata-only');
  assert.equal(body.executionAuthorized, false);
});

test('Moodboard to Mockups manifest names dependencies and safe recovery only', async () => {
  const response = await worker.fetch(new Request(`${origin}/api/runtime/moodboard-to-mockups`));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.contractId, 'sol/moodboard-to-mockups-runtime@v1');
  assert.deepEqual(body.dependencies.map((entry) => entry.id), ['promptos', 'chief', 'fcr']);
  assert.equal(body.privateDraftPersistence, false);
  assert.equal(body.registrationAuthorized, false);
});

test('runtime endpoints reject writes and other hostnames', async () => {
  assert.equal((await worker.fetch(new Request(`${origin}/api/health`, { method: 'POST' }))).status, 404);
  assert.equal((await worker.fetch(new Request('https://example.com/api/health'))).status, 404);
});
