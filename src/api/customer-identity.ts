// Standalone SOL customer boundary. Not registered on the public Worker or
// shared-token Console. Production adapters and storage are intentionally absent.
export type Purpose = "session" | "recovery";
export type Scope = Readonly<{ tenantId: string; providerId: string; issuer: string; subject: string }>;
export interface IdentityClaims {
  readonly issuer: string;
  readonly audience: string;
  readonly subject: string;
  readonly tenantId: string;
  readonly purpose: Purpose;
  readonly issuedAt: number;
  readonly expiresAt: number;
  readonly revoked: boolean;
  readonly challengeId?: string;
}
export interface IdentityProvider {
  readonly issuer: string;
  readonly audience: string;
  // Trusted, server-side adapter must independently verify signature, issuer,
  // audience, purpose, current revocation and proof; never echo untrusted input.
  verify(evidence: unknown): Promise<IdentityClaims | null>;
}
export interface AccountLink extends Scope {
  readonly accountId: string;
  readonly active: boolean;
}
export interface RecoveryChallenge extends Scope {
  readonly accountId: string;
  readonly challengeId: string;
  readonly version: string;
  readonly state: "pending" | "consumed" | "revoked";
  readonly issuedAt: number;
  readonly expiresAt: number;
}
export interface CustomerIdentityDependencies {
  readonly providers: ReadonlyMap<string, IdentityProvider>;
  readonly lookupAccount: (scope: Scope) => Promise<AccountLink | null>;
  readonly isAccountRevoked: (account: AccountLink) => Promise<boolean>;
  readonly readChallenge: (tenantId: string, challengeId: string) => Promise<RecoveryChallenge | null>;
  // Must atomically compare the entire expected record, require pending state,
  // unexpired time and still-active account, and commit consumption once.
  readonly consumeChallenge: (expected: RecoveryChallenge, nowMs: number) => Promise<boolean>;
  readonly now?: () => number;
}
export type Result =
  | Readonly<{ ok: false; reason: "identity_denied" | "recovery_denied" | "identity_unavailable" }>
  | Readonly<{ ok: true; tenantId: string; accountId: string; purpose: Purpose }>;
export type Request = Readonly<{ tenantId: string; providerId: string; evidence: unknown }>;
const MAX_PROOF_AGE_MS = 5 * 60_000;
const MAX_RECOVERY_AGE_MS = 15 * 60_000;
const opaque = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9._:-]{1,200}$/.test(s);
const time = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const fresh = (issued: unknown, expires: unknown, now: number, maxAge: number) =>
  time(issued) && time(expires) && time(now) && issued <= now && expires > now && expires > issued && expires - issued <= maxAge;
const sameScope = (a: Scope, b: Scope) => a.tenantId === b.tenantId && a.providerId === b.providerId &&
  a.issuer === b.issuer && a.subject === b.subject;
const denied = (purpose: Purpose): Result => ({ ok: false, reason: purpose === "session" ? "identity_denied" : "recovery_denied" });
const unavailable = (): Result => ({ ok: false, reason: "identity_unavailable" });
export function createCustomerIdentityBoundary(deps: CustomerIdentityDependencies) {
  const now = deps.now ?? Date.now;
  async function validate(request: Request, purpose: Purpose, challengeId?: string) {
    if (!opaque(request.tenantId) || !opaque(request.providerId) || request.evidence == null) return null;
    const provider = deps.providers.get(request.providerId);
    if (!provider || !provider.issuer || !provider.audience || typeof provider.verify !== "function") return null;
    const claims = await provider.verify(request.evidence);
    if (!claims || claims.issuer !== provider.issuer || claims.audience !== provider.audience ||
        claims.tenantId !== request.tenantId || !opaque(claims.subject) ||
        claims.purpose !== purpose || claims.challengeId !== challengeId || claims.revoked !== false ||
        !fresh(claims.issuedAt, claims.expiresAt, now(), MAX_PROOF_AGE_MS)) return null;
    const scope: Scope = { tenantId: claims.tenantId, providerId: request.providerId, issuer: claims.issuer, subject: claims.subject };
    const account = await deps.lookupAccount(scope);
    if (!account || !sameScope(account, scope) || !opaque(account.accountId) || account.active !== true ||
        (await deps.isAccountRevoked(account)) !== false ||
        !fresh(claims.issuedAt, claims.expiresAt, now(), MAX_PROOF_AGE_MS)) return null;
    return { scope, account, claims };
  }
  return {
    // This is a scoped identity result, not session issuance, entitlement,
    // account creation, access approval, or an HTTP response.
    async verifySessionIdentity(request: Request): Promise<Result> {
      try {
        const result = await validate(request, "session");
        return result ? { ok: true, tenantId: result.scope.tenantId, accountId: result.account.accountId, purpose: "session" } : denied("session");
      } catch { return unavailable(); }
    },
    // Recovery proofs bind to a preexisting independently issued challenge.
    // Consuming one proves recovery evidence only; it does not change account
    // credentials or mint a session. No email/challenge delivery happens here.
    async consumeRecoveryProof(request: Request & Readonly<{ challengeId: string }>): Promise<Result> {
      try {
        if (!opaque(request.challengeId)) return denied("recovery");
        const result = await validate(request, "recovery", request.challengeId);
        if (!result) return denied("recovery");
        const challenge = await deps.readChallenge(result.scope.tenantId, request.challengeId);
        if (!challenge || !sameScope(challenge, result.scope) || challenge.accountId !== result.account.accountId ||
            challenge.challengeId !== request.challengeId || !opaque(challenge.version) || challenge.state !== "pending" ||
            !fresh(challenge.issuedAt, challenge.expiresAt, now(), MAX_RECOVERY_AGE_MS) ||
            result.claims.issuedAt < challenge.issuedAt || (await deps.isAccountRevoked(result.account)) !== false) return denied("recovery");
        const commitTime = now();
        if (!fresh(challenge.issuedAt, challenge.expiresAt, commitTime, MAX_RECOVERY_AGE_MS) ||
            !fresh(result.claims.issuedAt, result.claims.expiresAt, commitTime, MAX_PROOF_AGE_MS)) return denied("recovery");
        return (await deps.consumeChallenge(challenge, commitTime)) === true
          ? { ok: true, tenantId: result.scope.tenantId, accountId: result.account.accountId, purpose: "recovery" }
          : denied("recovery");
      } catch { return unavailable(); }
    }
  };
}
