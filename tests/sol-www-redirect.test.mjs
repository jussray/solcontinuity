import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../workers/sol-www-redirect/worker.mjs';

test('redirects only the exact www SOL host and preserves path/query', async () => {
  for (const method of ['GET', 'HEAD']) {
    const response = await worker.fetch(new Request('https://www.sol.jussco.company/a%20b?x=1&x=2', { method }));
    assert.equal(response.status, 307);
    assert.equal(response.headers.get('Location'), 'https://sol.jussco.company/a%20b?x=1&x=2');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(await response.text(), '');
  }
});
test('rejects other hosts and non-read methods without redirecting', async () => {
  for (const host of ['sol.jussco.company', 'sol.foundercontrolroom.org', 'www.sol.jussco.company.example.invalid']) {
    const response = await worker.fetch(new Request(`https://${host}/`));
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('Location'), null);
  }
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const response = await worker.fetch(new Request('https://www.sol.jussco.company/', { method }));
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('Allow'), 'GET, HEAD');
    assert.equal(response.headers.get('Location'), null);
  }
});
test('root config identifies the existing redirect Worker and isolates previews', () => {
  const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
  assert.equal(config.name, 'sol-www-redirect');
  assert.equal(config.main, 'workers/sol-www-redirect/worker.mjs');
  assert.equal(config.compatibility_date, '2026-11-30');
  assert.equal(config.workers_dev, true);
  assert.equal(config.preview_urls, true);
  assert.deepEqual(config.previews, {});
  assert.deepEqual(config.routes, [
    { pattern: 'www.sol.jussco.company/*', zone_name: 'jussco.company' },
    { pattern: 'www.sol.jussco.company', custom_domain: true },
  ]);
});
