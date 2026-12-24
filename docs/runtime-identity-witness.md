# SOL runtime-identity production witness

Installed 2026-12-23 on Ray's order: production witness **in app / in repo**
for SOL (extending the StoryEngine witness). A check that lives only in a
cron, memory, or chat is not implanted; this one lives with the Workers it
verifies, with guard tests in `tests/runtime-identity-witness.test.mjs`
(wired into `npm test`, so existing CI runs them on every exact head).

## What it proves, and what it does not

Both live SOL doors expose a read-only identity endpoint:

- `GET https://sol.foundercontrolroom.org/runtime-identity`
  (`front-door/worker.mjs`, `wrangler.front-door.jsonc`)
- `GET https://sol.jussco.company/runtime-identity`
  (`sol-jussco-site/router.mjs`, generated into `sol-jussco-site/worker.mjs`,
  `sol-jussco-site/wrangler.jsonc`)

Response body is exactly two fields, nothing else:

```json
{ "release_sha": "<40-hex main SHA bound at deploy>", "runtime_mode": "front-door-static" }
```

`release_sha` comes from the `RELEASE_SHA` Worker var bound at deploy time.
Both wrangler configs default it to `"unknown"`, so a deploy that forgets to
bind the SHA reports `unknown` and fails the witness — it can never inherit
a stale or invented SHA. No secrets, no sign-in, `Cache-Control: no-store`.

The witness (`scripts/witness-live-vs-main.mjs`, `npm run witness:live`)
compares the live `release_sha` against an expected main SHA:

| Verdict | Meaning | Exit |
| --- | --- | --- |
| `PASS` | live `release_sha` == expected main SHA | 0 |
| `LAG_FAIL_LOUD` | live is a different real SHA: merged ≠ deployed | 2 |
| `UNKNOWN_WITHHELD` | identity unreadable / `unknown` / no expected SHA | 3 |

`UNKNOWN` is withheld, never rounded up to a pass. A pass proves only that
the deployed Worker was bound to that main SHA; it does not prove hosted
Console deployment, provider quorum, checkout, or any paid entitlement
(those stay separate, per the README evidence boundary).

## Run it

```bash
npm run witness:live -- --expected "$(git rev-parse origin/main)"
npm run witness:live -- --url https://sol.jussco.company/runtime-identity \
  --expected "$(git rev-parse origin/main)"
```

`EXPECTED_SHA` / `GITHUB_SHA` are honored when `--expected` is omitted.

## Manual founder-gated deploy step

Deployment remains an explicit founder decision (README "Founder gates").
The witness never deploys and never flips a domain. When it fails loud or
withholds, the clearing step is:

1. Stage the exact-head candidate: run the **SOL exact-main front-door
   candidate (stage only)** workflow on current main and review its receipt.
2. Founder deploys the reviewed main, binding its SHA:

   ```bash
   npx wrangler deploy -c wrangler.front-door.jsonc \
     --var RELEASE_SHA:$(git rev-parse HEAD) \
     --var RUNTIME_MODE:front-door-static
   npx wrangler deploy -c sol-jussco-site/wrangler.jsonc \
     --var RELEASE_SHA:$(git rev-parse HEAD) \
     --var RUNTIME_MODE:standalone-static
   ```

3. Re-run the witness for both doors until both pass. Only then is
   "merged" also "deployed" for SOL's public doors.
