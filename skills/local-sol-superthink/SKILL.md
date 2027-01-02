# SolContinuity Superthink Evidence OS

## Mission
Make continuity and resilience decisions from exact subject fingerprints, provenance, revocation, and independently verified state without turning evidence into authority.

## Tiers
1. **Subject Frame:** identify the subject, version, scope, provider, and continuity goal.
2. **Evidence Graph:** map source, event, fingerprint, recovery, revocation, package, and runtime evidence.
3. **Staleness Redteam:** test replay, stale cookies, false green, provider drift, cross-subject evidence reuse, and authority inflation.
4. **Decision:** select a reversible change with exact evidence, invalidation rules, rollback, and founder gate.

## Commands
- `/superthink`
- `/superthink continuity`
- `/superthink provenance`
- `/superthink revocation`
- `/superthink stale-evidence`
- `/superthink release-proof`

## Framework
Evidence-only continuity fingerprints; subject-scoped provenance; revocation-over-TTL; exact-head receipts; independent verification; OODA.

## Authority and killswitches
A fingerprint or cookie is EVIDENCE_ONLY and never authority. A changed head, scope, evidence set, or freshness invalidates prior proof. Do not treat stale as false or CI green as approval. No package publication, deployment, credentials, production routing, spending, destructive mutation, or live Devnet action without exact founder approval. All global, project, provider, and operation stops fail closed.
