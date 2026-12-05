// Advisory observation; never invokes failover. The caller must authenticate the receipt.
export function checkPartnerHealth(receipt, expected) {
  const { product, release, nowMs, maxAgeMs } = expected;
  const at = receipt?.observedAtMs;
  const healthy = typeof product === 'string' && product.length > 0 && typeof release === 'string' && release.length > 0 && Number.isSafeInteger(nowMs) && nowMs >= 0 && Number.isSafeInteger(maxAgeMs) && maxAgeMs >= 0 && Number.isSafeInteger(at) && at >= 0 && at <= nowMs && nowMs - at <= maxAgeMs && receipt?.product === product && receipt.release === release && receipt.ok === true;
  return { healthy, canFailover: false };
}
