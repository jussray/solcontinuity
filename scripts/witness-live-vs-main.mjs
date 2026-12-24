// SOL production witness: live /runtime-identity vs expected main SHA.
//
// Ray's in-app/in-repo order (2026-12-23): the witness lives in this repo,
// next to the Workers it checks. It is read-only: it never deploys, never
// flips a domain, and needs no secrets. Deployment stays founder-gated
// (see docs/runtime-identity-witness.md).
//
// Verdicts:
//   PASS             live release_sha == expected SHA          (exit 0)
//   LAG_FAIL_LOUD    live release_sha is a different real SHA  (exit 2)
//   UNKNOWN_WITHHELD identity unreadable / unknown / no SHA    (exit 3)
// UNKNOWN is withheld, never rounded up to a pass.
import { pathToFileURL } from 'node:url';

export const DEFAULT_IDENTITY_URL =
  'https://sol.foundercontrolroom.org/runtime-identity';
export const STANDALONE_IDENTITY_URL =
  'https://sol.jussco.company/runtime-identity';

export const MANUAL_DEPLOY_STEP = [
  'Manual founder-gated deploy step (witness only; this script never deploys):',
  '  1. Stage the exact-head candidate: run the "SOL exact-main front-door',
  '     candidate (stage only)" workflow on current main.',
  '  2. Founder deploys the reviewed main, binding its SHA:',
  '     npx wrangler deploy -c wrangler.front-door.jsonc \\',
  '       --var RELEASE_SHA:$(git rev-parse HEAD) \\',
  '       --var RUNTIME_MODE:front-door-static',
  '     npx wrangler deploy -c sol-jussco-site/wrangler.jsonc \\',
  '       --var RELEASE_SHA:$(git rev-parse HEAD) \\',
  '       --var RUNTIME_MODE:standalone-static',
  '  3. Re-run this witness until it passes for both doors.',
].join('\n');

const SHA_PATTERN = /^[0-9a-f]{40}$/;

export function classifyWitness({ expectedSha, live }) {
  if (typeof expectedSha !== 'string' || !SHA_PATTERN.test(expectedSha)) {
    return {
      verdict: 'UNKNOWN_WITHHELD',
      exitCode: 3,
      message:
        'UNKNOWN withheld: no valid expected main SHA supplied ' +
        '(--expected <40-hex> or EXPECTED_SHA). Live parity is not claimed.',
    };
  }
  const releaseSha = live?.release_sha;
  if (
    !live ||
    typeof releaseSha !== 'string' ||
    !SHA_PATTERN.test(releaseSha) ||
    typeof live.runtime_mode !== 'string' ||
    !live.runtime_mode
  ) {
    return {
      verdict: 'UNKNOWN_WITHHELD',
      exitCode: 3,
      message:
        'UNKNOWN withheld: live /runtime-identity is unreadable or reports ' +
        `release_sha=${JSON.stringify(releaseSha ?? null)}. ` +
        'Merged is not deployed; live parity is not claimed.\n' +
        MANUAL_DEPLOY_STEP,
    };
  }
  if (releaseSha === expectedSha) {
    return {
      verdict: 'PASS',
      exitCode: 0,
      message:
        `PASS: live release_sha ${releaseSha} ` +
        `(runtime_mode=${live.runtime_mode}) matches expected main.`,
    };
  }
  return {
    verdict: 'LAG_FAIL_LOUD',
    exitCode: 2,
    message:
      `FAIL LOUD: live release_sha ${releaseSha} ` +
      `(runtime_mode=${live.runtime_mode}) lags expected main ` +
      `${expectedSha}. Merged is not deployed.\n` +
      MANUAL_DEPLOY_STEP,
  };
}

export async function runWitness({
  url = DEFAULT_IDENTITY_URL,
  expectedSha,
  fetchImpl = fetch,
} = {}) {
  let live = null;
  let httpStatus = null;
  try {
    const response = await fetchImpl(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    httpStatus = response.status;
    if (response.ok) {
      live = await response.json().catch(() => null);
    }
  } catch {
    live = null;
  }
  const result = classifyWitness({ expectedSha, live });
  return { url, expectedSha: expectedSha ?? null, httpStatus, live, ...result };
}

function parseArgs(argv) {
  const args = { url: DEFAULT_IDENTITY_URL, expectedSha: undefined };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--url') args.url = argv[++i];
    else if (argv[i] === '--expected') args.expectedSha = argv[++i];
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  args.expectedSha ??=
    process.env.EXPECTED_SHA ?? process.env.GITHUB_SHA ?? undefined;
  return args;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const result = await runWitness(parseArgs(process.argv.slice(2)));
  console.log(
    JSON.stringify(
      {
        witness: 'sol-live-vs-main/v1',
        url: result.url,
        expected_sha: result.expectedSha,
        http_status: result.httpStatus,
        live: result.live,
        verdict: result.verdict,
      },
      null,
      2,
    ),
  );
  console.error(result.message);
  process.exitCode = result.exitCode;
}
