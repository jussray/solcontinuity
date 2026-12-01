import { types } from "node:util";

/**
 * Private in-process classifier for a reviewed, minimized FCR observation.
 * This is not an endpoint, a Stripe/JussPay adapter, or a receipt authenticator.
 */
const SCHEMA = "sol/fcr-commerce-observation@v1";
const SHA256 = /^[0-9a-f]{64}$/;
const SHA40 = /^[0-9a-f]{40}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const KEYS = ["schema", "product", "status", "observedAt", "releaseSha", "observationFingerprint"];
const MAX_AGE_MS = 5 * 60 * 1000;

type Status = "payment_recorded" | "refund_hold" | "dispute_hold";
type State = "observed_unverified" | "invalid_observation" | "stale_observation";

export interface CommerceObservationDisposition {
  readonly state: State;
  readonly action: "none";
  readonly provenanceVerified: false;
  readonly settlementVerified: false;
  readonly entitlementAuthorized: false;
  readonly mutationAuthorized: false;
}

function hold(state: State): CommerceObservationDisposition {
  return Object.freeze({
    state,
    action: "none",
    provenanceVerified: false,
    settlementVerified: false,
    entitlementAuthorized: false,
    mutationAuthorized: false,
  });
}

function isStatus(value: unknown): value is Status {
  return value === "payment_recorded" || value === "refund_hold" || value === "dispute_hold";
}

/**
 * Transport and authorization remain outside this function. The fingerprint
 * and release SHA are supplied references, not proof of source authenticity.
 * No raw receipt, amount, customer data, credential, or order ID is accepted
 * or returned. The explicit clock keeps replay/staleness checks testable.
 */
export function classifyCommerceObservation(input: unknown, nowMs: number): CommerceObservationDisposition {
  if (!Number.isSafeInteger(nowMs) || nowMs <= 0 || input === null || typeof input !== "object"
    || types.isProxy(input) || Array.isArray(input) || (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null)) {
    return hold("invalid_observation");
  }
  const descriptors = Object.getOwnPropertyDescriptors(input);
  if (Reflect.ownKeys(descriptors).length !== KEYS.length
    || KEYS.some(key => !Object.hasOwn(descriptors, key) || !Object.hasOwn(descriptors[key]!, "value"))) {
    return hold("invalid_observation");
  }
  const { schema, product, status, observedAt, releaseSha, observationFingerprint } =
    Object.fromEntries(KEYS.map(key => [key, descriptors[key]!.value as unknown]));
  if (schema !== SCHEMA || product !== "sol" || !isStatus(status)
    || typeof releaseSha !== "string" || !SHA40.test(releaseSha) || /^0+$/.test(releaseSha)
    || typeof observationFingerprint !== "string" || !SHA256.test(observationFingerprint) || /^0+$/.test(observationFingerprint)
    || typeof observedAt !== "string" || !ISO_UTC.test(observedAt)) return hold("invalid_observation");
  const timestamp = Date.parse(observedAt);
  if (!Number.isFinite(timestamp) || timestamp <= 0 || new Date(timestamp).toISOString() !== observedAt || timestamp > nowMs) {
    return hold("invalid_observation");
  }
  return hold(nowMs - timestamp > MAX_AGE_MS ? "stale_observation" : "observed_unverified");
}
