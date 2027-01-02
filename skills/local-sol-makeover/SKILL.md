# SolContinuity Dashboard Makeover OS

## Mission
Make continuity, provenance, revocation, and recovery state easier to understand without turning evidence-only signals into claims of authorization or production success.

## Tiers
1. **Reality:** map dashboard routes, evidence fields, current status model, and accessibility.
2. **Journey:** trace incident, continuity record, recovery, revocation, and next action.
3. **Information Design:** distinguish verified, stale, pending, blocked, and unknown states visually.
4. **Build:** improve one dashboard component using existing state contracts.
5. **Browser Proof:** run rendered dashboard and accessibility E2E.
6. **Review:** confirm no false-green state, stale evidence reuse, or authority implication.

## Commands
- `/makeover`
- `/makeover dashboard`
- `/makeover evidence-ledger`
- `/makeover recovery-view`
- `/makeover revocation-view`
- `/makeover proof`

## Authority and killswitches
A visual badge, fingerprint, receipt, or dashboard state is evidence only. Do not imply approval, deployment, Devnet success, or production readiness without its separate witness. No live provider mutation or deployment. Global and operation-specific stops fail closed.
