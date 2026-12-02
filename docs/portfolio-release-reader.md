# Signed release evidence reader

The SDK exposes verifyPortfolioRelease and createSignedReleaseReader. Configure a trusted HTTPS endpoint and an independently managed Ed25519 public KeyObject for each of the five release phases. Configuration is operator-owned, never supplied by a release packet.

The reader sends a read-only GET with project, repo, head, artifact and phase query parameters. The endpoint returns JSON with exactly two fields: payload (the exact UTF-8 JSON string of the observation) and signature (standard base64 Ed25519 signature of that string). The observation contains project, repo, head, artifact, phase, outcome, observedAt and evidence as specified by the verifier. Providers must authorize these scoped identifiers for disclosure; do not configure unapproved endpoints.

The reader rejects insecure endpoints, redirects, invalid signatures, oversized responses and provider errors. The verifier independently checks the returned identity, phase, outcome and freshness against a trusted caller timestamp. A valid signature proves possession of the configured signing key, not truth of the underlying observation or organizational independence. Matching receipts grant no authority.

No provider endpoint or signing key is provisioned by this change. Configure and validate actual independent evidence producers and protected hosting separately before production use. Never send secrets or customer data in evidence packets.

Rollback: revert the reviewed change through the normal protected-branch process. No infrastructure or runtime mutation is performed by the reader itself.
