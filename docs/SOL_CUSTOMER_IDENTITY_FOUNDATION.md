# Standalone SOL identity boundary (source-only candidate)
Base source: jussray/solcontinuity main 66bd29dc65f45d2048823d32b10ce4a97a792c24.

This module is not connected to the static standalone Worker, does not activate
accounts, does not issue a browser session, and does not send email or change
credentials. The existing Console token and FCR identity remain separate.

A production adapter must verify provider signatures and claims independently,
including issuer/audience, tenant, opaque subject, purpose, short lifetime and
revocation. A trusted account store must bind the exact provider/issuer/subject
and tenant to one active opaque account. Recovery requires a purpose-specific
proof bound to a previously issued challenge and an atomic, durable single-use
consume operation that compares the full immutable record and active account.
No public account creation or recovery initiation endpoints are implemented.

Before integration: founder-approved provider/issuer/audience, account enrollment
and recovery/delivery policy; scoped durable account+challenge store (D1 or approved
equivalent with atomic CAS and expiry); separate session control, paid/free
entitlements and rate/abuse protection; real provider readback, approved consent,
exact-head tests/review, deployed HTTPS and authorized HTTP 200 feature response
with persisted state. Missing dependencies fail closed. Offline fixtures do not
prove production provider verification or storage durability.
