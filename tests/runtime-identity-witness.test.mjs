// Guard tests for the SOL in-repo production witness (Ray, 2026-12-23:
// in-app/in-repo; a cron/memory/chat-only check is not implanted).
// Covers both live doors' /runtime-identity endpoint and the witness
// verdicts: match passes, lag fails loud naming the manual founder-gated
// deploy step, unreadable identity is UNKNOWN withheld.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import frontDoor from '../front-door/worker.mjs';
import standalone from '../sol-jussco-site/worker.mjs';
import {
  classifyWitness,
  runWitness,
  MANUAL_DEPLOY_STEP,
} from '../scripts/witness-live-vs-main.mjs';

const SHA = '66bd29dc65f45d2048823d32b10ce4a97a792c24';
const OTHER_SHA = 'c080d5ab00000000000000000000000000000000';

const doors = [
  {
    name: 'front-door (sol.foundercontrolroom.org)',
    worker: frontDoor,
    origin: 'https://sol.foundercontrolroom.org',
    defaultMode: 'front-door-static',
    config: '../wrangler.front-door.jsonc',
  },
  {
    name: 'standalone (sol.jussco.company)',
    worker: standalone,
    origin: 'https://sol.jussco.company',
    defaultMode: 'standalone-static',
    config: '../sol-jussco-site/wrangler.jsonc',
  },
];

for (const door of doors) {
  test(`${door.name}: /runtime-identity reports only release_sha + runtime_mode`, async () => {
    const r = await door.worker.fetch(
      new Request(`${door.origin}/runtime-identity`),
      { RELEASE_SHA: SHA, RUNTIME_MODE: door.defaultMode },
    );
    assert.equal(r.status, 200);
    assert.match(r.headers.get('Content-Type'), /application\/json/);
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    const body = await r.json();
    assert.deepEqual(Object.keys(body).sort(), ['release_sha', 'runtime_mode']);
    assert.equal(body.release_sha, SHA);
    assert.equal(body.runtime_mode, door.defaultMode);
  });

  test(`${door.name}: unbound RELEASE_SHA reports unknown, never a fake SHA`, async () => {
    for (const env of [undefined, {}, { RELEASE_SHA: '' }]) {
      const r = await door.worker.fetch(
        new Request(`${door.origin}/runtime-identity`),
        env,
      );
      assert.equal(r.status, 200);
      const body = await r.json();
      assert.equal(body.release_sha, 'unknown');
      assert.equal(body.runtime_mode, door.defaultMode);
    }
  });

  test(`${door.name}: identity is GET/HEAD on its own host only`, async () => {
    const env = { RELEASE_SHA: SHA };
    const head = await door.worker.fetch(
      new Request(`${door.origin}/runtime-identity`, { method: 'HEAD' }),
      env,
    );
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    assert.equal(
      (
        await door.worker.fetch(
          new Request(`${door.origin}/runtime-identity`, { method: 'POST' }),
          env,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await door.worker.fetch(
          new Request('https://example.com/runtime-identity'),
          env,
        )
      ).status,
      404,
    );
  });

  test(`${door.name}: wrangler vars default RELEASE_SHA to unknown`, () => {
    const cfg = JSON.parse(
      readFileSync(new URL(door.config, import.meta.url), 'utf8'),
    );
    // A deploy that forgets --var RELEASE_SHA must fail the witness loud,
    // not inherit a stale or invented SHA.
    assert.equal(cfg.vars.RELEASE_SHA, 'unknown');
    assert.equal(cfg.vars.RUNTIME_MODE, door.defaultMode);
  });
}

test('witness: live SHA matching main passes', () => {
  const r = classifyWitness({
    expectedSha: SHA,
    live: { release_sha: SHA, runtime_mode: 'front-door-static' },
  });
  assert.equal(r.verdict, 'PASS');
  assert.equal(r.exitCode, 0);
});

test('witness: live SHA lagging main fails loud and names the manual deploy step', () => {
  const r = classifyWitness({
    expectedSha: SHA,
    live: { release_sha: OTHER_SHA, runtime_mode: 'front-door-static' },
  });
  assert.equal(r.verdict, 'LAG_FAIL_LOUD');
  assert.equal(r.exitCode, 2);
  assert.match(r.message, /FAIL LOUD/);
  assert.match(r.message, /Merged is not deployed/);
  assert.match(r.message, /founder-gated/);
  assert.match(r.message, /wrangler deploy -c wrangler\.front-door\.jsonc/);
  assert.match(r.message, /wrangler deploy -c sol-jussco-site\/wrangler\.jsonc/);
  assert.ok(r.message.includes(MANUAL_DEPLOY_STEP));
});

test('witness: unreadable identity is UNKNOWN withheld, never a pass', async () => {
  const cases = [
    // endpoint missing on the live (older) Worker
    async () => new Response('Not found', { status: 404 }),
    // non-JSON body
    async () => new Response('<html>hi</html>', { status: 200 }),
    // identity present but SHA unbound at deploy time
    async () =>
      Response.json({ release_sha: 'unknown', runtime_mode: 'front-door-static' }),
    // malformed identity shape
    async () => Response.json({ release_sha: SHA }),
    // network failure
    async () => {
      throw new Error('unreachable');
    },
  ];
  for (const fetchImpl of cases) {
    const r = await runWitness({ expectedSha: SHA, fetchImpl });
    assert.equal(r.verdict, 'UNKNOWN_WITHHELD');
    assert.equal(r.exitCode, 3);
    assert.match(r.message, /UNKNOWN withheld/);
  }
});

test('witness: missing expected SHA is UNKNOWN withheld', () => {
  const r = classifyWitness({
    expectedSha: undefined,
    live: { release_sha: SHA, runtime_mode: 'front-door-static' },
  });
  assert.equal(r.verdict, 'UNKNOWN_WITHHELD');
  assert.equal(r.exitCode, 3);
});
