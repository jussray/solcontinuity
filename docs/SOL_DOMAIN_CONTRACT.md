# SOL domain contract

- sol.jussco.company: standalone public product, galaxy and gold, independent account-preview pages. Dedicated Worker sol-jussco-site.
- sol.foundercontrolroom.org: FCR integration, continuity oversight and evidence. Separate Worker and release gate. This standalone release does not modify FCR.

Do not share account sessions, data, or admin routes across the domains. Public account previews collect nothing. The existing Console token is not customer identity. Production customer auth requires a separately reviewed identity and recovery backend. The standalone vector background is a reconstructed design, not the original bitmap. Existing mockup files remain retained but unserved.

Build: node scripts/build-standalone-sol.mjs. Check: node --test tests/standalone-sol.test.mjs. Deploy reviewed exact head: npx wrangler deploy --config sol-jussco-site/wrangler.jsonc. Verify custom-domain and wildcard precedence. Do not alter FCR or unrelated wildcard routes.

## Standalone release identity candidate

The standalone Worker exposes GET/HEAD `/api/release` with only its provider version ID and full lowercase Git commit tag. Missing or malformed metadata returns 503; other methods and domains remain denied. A release tag alone is not source verification: compare the approved main commit with the provider's active deployment and live response after a founder-authorized deployment. No account backend, customer entitlement, or operational Console is introduced by this endpoint. Do not certify the product from this public receipt alone.

The protected standalone release workflow requires six current-main push workflow successes: canonical `verify`, Repo Reality Evidence, Agent Contract v1, Operational Action Proof, Redis Session Revocation Proof and Redis AOF Server Restart Operational Proof. Missing, failed, skipped, queued, stale or non-push evidence blocks release. Recheck all six before promotion. The protected `production` environment requires independent review with self-review disabled. These checks establish release eligibility, not customer-account readiness.
