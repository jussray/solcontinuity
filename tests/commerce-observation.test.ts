import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyCommerceObservation } from "../src/core/commerce-observation.js";

const now = Date.parse("2026-12-01T09:00:00.000Z");
const fixture = {
  schema: "sol/fcr-commerce-observation@v1",
  product: "sol",
  status: "payment_recorded",
  observedAt: "2026-12-01T08:59:00.000Z",
  releaseSha: "a".repeat(40),
  observationFingerprint: "b".repeat(64),
};

test("observations and adverse states never grant settlement, entitlement or action", () => {
  for (const status of ["payment_recorded", "refund_hold", "dispute_hold"]) {
    const result = classifyCommerceObservation({ ...fixture, status }, now);
    assert.deepEqual(result, {
      state: "observed_unverified", action: "none", provenanceVerified: false, settlementVerified: false,
      entitlementAuthorized: false, mutationAuthorized: false,
    });
    assert.ok(Object.isFrozen(result));
    assert.doesNotMatch(JSON.stringify(result), /releaseSha|observationFingerprint|payment_recorded|refund_hold|dispute_hold/);
  }
});

test("rejects cross-product, unknown event kinds, wrong schema and invalid fingerprints", () => {
  for (const changes of [
    { product: "jbh" }, { product: "truthweaver" }, { status: "fulfillment_dispatched" },
    { schema: "jusspay/commerce-receipt@v1" }, { releaseSha: "a".repeat(7) },
    { releaseSha: "0".repeat(40) }, { observationFingerprint: "0".repeat(64) },
  ]) assert.equal(classifyCommerceObservation({ ...fixture, ...changes }, now).state, "invalid_observation");
});

test("rejects raw receipt fields, provider claims and inherited/accessor fields without evaluating them", () => {
  for (const extra of [{ receiptId: "opaque-fixture" }, { settlementVerified: true }, { email: "fixture@example.invalid" }, { grossMinor: 100 }]) {
    const result = classifyCommerceObservation({ ...fixture, ...extra }, now);
    assert.equal(result.state, "invalid_observation");
    assert.equal(result.action, "none");
  }
  assert.equal(classifyCommerceObservation(Object.create(fixture), now).state, "invalid_observation");
  const getters = { ...fixture };
  Object.defineProperty(getters, "status", { get() { throw Error("must not evaluate"); } });
  assert.equal(classifyCommerceObservation(getters, now).state, "invalid_observation");
  const proxy = new Proxy(fixture, { getPrototypeOf() { throw Error("must not evaluate"); } });
  assert.equal(classifyCommerceObservation(proxy, now).state, "invalid_observation");
});

test("enforces canonical exact timestamps and rejects invalid or future clocks", () => {
  for (const observedAt of ["2026-12-01T09:00:00.001Z", "2026-12-01T08:59:00Z", "2026-11-31T08:59:00.000Z"]) {
    assert.equal(classifyCommerceObservation({ ...fixture, observedAt }, now).state, "invalid_observation");
  }
  assert.equal(classifyCommerceObservation(fixture, Number.NaN).state, "invalid_observation");
});

test("marks the five-minute boundary accurately and never emits action", () => {
  const edge = classifyCommerceObservation({ ...fixture, observedAt: "2026-12-01T08:55:00.000Z" }, now);
  const expired = classifyCommerceObservation({ ...fixture, observedAt: "2026-12-01T08:54:59.999Z" }, now);
  assert.equal(edge.state, "observed_unverified");
  assert.equal(expired.state, "stale_observation");
  assert.equal(expired.action, "none");
});
