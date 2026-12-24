import { test } from "node:test";
import assert from "node:assert/strict";
import { createCustomerIdentityBoundary, type AccountLink, type IdentityClaims, type CustomerIdentityDependencies, type RecoveryChallenge } from "../src/api/customer-identity.js";

const NOW = 1_000_000;
const scope = { tenantId: "tenant-a", providerId: "fixture", issuer: "https://fixture.invalid", subject: "subject-1" };
const base: IdentityClaims = { tenantId: scope.tenantId, issuer: scope.issuer, subject: scope.subject, audience: "sol-public", purpose: "session", issuedAt: NOW-1000, expiresAt: NOW+1000, revoked: false };
const request = { tenantId: scope.tenantId, providerId: scope.providerId, evidence: Symbol("test-proof") };
function fixture(overrides: Partial<CustomerIdentityDependencies> = {}, claims: IdentityClaims | null = base, link: AccountLink | null = {...scope,accountId:"account-a",active:true}, challenge: RecoveryChallenge = { ...scope, accountId:"account-a",challengeId:"ch-1",version:"v1",state:"pending",issuedAt:NOW-2000,expiresAt:NOW+2000 }) {
  let count = 0;
  let current = challenge;
  // Fixture is NOT a provider verifier or durable store. Only accepts a
  // dedicated in-process symbol; raw caller claims never become trusted.
  const deps: CustomerIdentityDependencies = {
    providers: new Map([[scope.providerId, {issuer:scope.issuer,audience:"sol-public",verify:async evidence => evidence === request.evidence ? claims : null}]]),
    lookupAccount: async () => link,
    isAccountRevoked: async () => false,
    readChallenge: async () => current,
    consumeChallenge: async (expected, now) => {
      if (current !== expected || current.state !== "pending" || current.expiresAt <= now) return false;
      count++; current = { ...current, state:"consumed" }; return true;
    },
    now: () => NOW,
    ...overrides
  };
  return { boundary: createCustomerIdentityBoundary(deps), count: () => count };
}
test("verified session returns only scoped opaque local account", async () => {
  assert.deepEqual(await fixture().boundary.verifySessionIdentity(request), {ok:true,tenantId:"tenant-a",accountId:"account-a",purpose:"session"});
});
test("unknown provider and caller-supplied claim object denied", async () => {
  const b=fixture().boundary;
  assert.equal((await b.verifySessionIdentity({...request,providerId:"FCR"})).ok,false);
  assert.equal((await b.verifySessionIdentity({...request,evidence:base})).ok,false);
});
for (const [name,changed] of Object.entries({issuer:{issuer:"evil"},audience:{audience:"fcr"},tenant:{tenantId:"tenant-b"},revoked:{revoked:true},expired:{expiresAt:NOW},future:{issuedAt:NOW+1},long:{expiresAt:NOW+300_001},subject:{subject:""},purpose:{purpose:"recovery"},challenge:{challengeId:"ch-1"}})) {
  test("rejects invalid session "+name, async () => {
    assert.equal((await fixture({}, {...base,...changed} as IdentityClaims).boundary.verifySessionIdentity(request)).ok,false);
  });
}
test("invalid account scope, inactive account, revoked or unavailable storage denies", async () => {
  for (const link of [null,{...scope,tenantId:"tenant-b",accountId:"a",active:true},{...scope,accountId:"a",active:false}]) assert.equal((await fixture({},base,link).boundary.verifySessionIdentity(request)).ok,false);
  assert.equal((await fixture({isAccountRevoked:async()=>true}).boundary.verifySessionIdentity(request)).ok,false);
  assert.equal((await fixture({lookupAccount:async()=>{throw Error("fixture storage");}}).boundary.verifySessionIdentity(request)).ok,false);
});
const recovery:IdentityClaims={...base,purpose:"recovery",challengeId:"ch-1"};
const rr={...request,challengeId:"ch-1"};
test("concurrent recovery proof consumes only once, not a session",async()=>{
  const f=fixture({},recovery);
  const a=await Promise.all([f.boundary.consumeRecoveryProof(rr),f.boundary.consumeRecoveryProof(rr)]);
  assert.equal(a.filter(x=>x.ok).length,1); assert.equal(f.count(),1);
  assert.deepEqual(a.find(x=>x.ok),{ok:true,tenantId:"tenant-a",accountId:"account-a",purpose:"recovery"});
  assert.equal((await f.boundary.consumeRecoveryProof(rr)).ok,false);
  assert.equal((await f.boundary.verifySessionIdentity(request)).ok,false);
});
test("wrong-purpose, wrong-challenge, expired or revoked challenges deny",async()=>{
  assert.equal((await fixture().boundary.consumeRecoveryProof(rr)).ok,false);
  assert.equal((await fixture({},recovery).boundary.consumeRecoveryProof({...rr,challengeId:"ch-2"})).ok,false);
  const c: RecoveryChallenge={...scope,accountId:"account-a",challengeId:"ch-1",version:"v1",state:"pending",issuedAt:NOW-2000,expiresAt:NOW+2000};
  for(const change of [{expiresAt:NOW},{state:"revoked" as const},{tenantId:"tenant-b"},{accountId:"other"},{issuedAt:NOW-1},{expiresAt:NOW+900_001}]){
    const f=fixture({},recovery,undefined,{...c,...change});
    assert.equal((await f.boundary.consumeRecoveryProof(rr)).ok,false);assert.equal(f.count(),0);
  }
});
test("CAS failure or unavailable challenge store never asserts recovery",async()=>{
  assert.equal((await fixture({consumeChallenge:async()=>false},recovery).boundary.consumeRecoveryProof(rr)).ok,false);
  assert.equal((await fixture({readChallenge:async()=>null},recovery).boundary.consumeRecoveryProof(rr)).ok,false);
  assert.equal((await fixture({consumeChallenge:async()=>{throw Error("fixture storage");}},recovery).boundary.consumeRecoveryProof(rr)).ok,false);
});
