import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const targets = {
  'jussco-front-door': ['sol-jussco-site/wrangler.jsonc', 'worker.mjs', 'sol-jussco-site/worker.mjs', 'sol-jussco-site', { pattern: 'sol.jussco.company', custom_domain: true }],
  'fcr-front-door': ['wrangler.front-door.jsonc', 'front-door/worker.mjs', 'front-door/worker.mjs', 'solcontinuity-public-site', { pattern: 'sol.foundercontrolroom.org/*', zone_name: 'foundercontrolroom.org' }],
};

export function stageCandidate(s, read = readFileSync) {
  if (s.repo !== 'jussray/solcontinuity' || s.event !== 'workflow_dispatch' || s.ref !== 'refs/heads/main' ||
      s.actor !== 'jussray' || s.triggeringActor !== 'jussray' || s.approval !== 'stage-reviewed-exact-head') {
    throw new Error('Founder-only manual main staging required');
  }
  if (!/^[a-f0-9]{40}$/.test(s.expected ?? '') || [s.eventSha, s.checkout, s.remoteMain].some(x => x !== s.expected)) {
    throw new Error('Expected SHA must match event, checked-out source, and current remote main');
  }
  if (!Object.hasOwn(targets, s.target)) throw new Error('One approved SOL target is required');
  const [configPath, main, sourcePath, worker, route] = targets[s.target];
  const configBytes = read(configPath);
  const config = JSON.parse(configBytes);
  if (s.target === 'jussco-front-door' && config.workers_dev !== false) {
    throw new Error('Standalone SOL workers.dev must be disabled');
  }
  const actual = config.routes?.[0];
  if (config.name !== worker || config.main !== main || config.preview_urls !== false ||
      config.routes?.length !== 1 || !actual || Object.keys(actual).length !== Object.keys(route).length ||
      Object.entries(route).some(([k, v]) => actual[k] !== v)) {
    throw new Error('Worker name, entry, route, or preview scope differs from target');
  }
  const source = read(sourcePath);
  if (!source.length) throw new Error('Empty Worker source');
  const hash = x => createHash('sha256').update(x).digest('hex');
  return { schema: 'sol-front-door-stage/v1', repository: s.repo, sourceSha: s.expected,
    target: s.target, worker, configPath, sourcePath, configSha256: hash(configBytes),
    sourceSha256: hash(source), stageOnly: true, authorizesPromotion: false,
    providerMutationPerformed: false, rolloutVerified: false };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const e = process.env;
  const receipt = stageCandidate({ repo: e.GITHUB_REPOSITORY, event: e.GITHUB_EVENT_NAME, ref: e.GITHUB_REF,
    actor: e.GITHUB_ACTOR, triggeringActor: e.GITHUB_TRIGGERING_ACTOR, approval: e.SOL_STAGE_APPROVAL,
    expected: e.SOL_EXPECTED_SHA, eventSha: e.GITHUB_SHA, checkout: e.SOL_CHECKOUT_SHA,
    remoteMain: e.SOL_REMOTE_MAIN_SHA, target: e.SOL_FRONT_DOOR_TARGET });
  console.log(JSON.stringify(receipt, null, 2));
}
