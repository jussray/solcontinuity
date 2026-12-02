const phases = ['local_test', 'ci_check', 'source_inspection', 'deployment_observation', 'runtime_observation'] as const;
export type ReleasePhase = typeof phases[number];
type Identity = Readonly<{ project: string; repo: string; head: string; artifact: string }>;
type Reader = (identity: Identity, phase: ReleasePhase) => Promise<unknown>;
const keys = ['project', 'repo', 'head', 'artifact'];
const exact = (v: unknown, names: readonly string[]): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join(',') === [...names].sort().join(',');
const match = (v: unknown, re: RegExp): v is string => typeof v === 'string' && re.test(v);
const same = (v: Record<string, unknown>, identity: Identity) => v.project === identity.project && v.repo === identity.repo && v.head === identity.head && v.artifact === identity.artifact;
const result = (status: 'blocked' | 'observations_matched', receipts: readonly string[] = []) => ({ status, receipts, authority: 'none' as const, activation: false as const });
/** Reader must be supplied by a trusted, independent, read-only provider adapter. Matching observations do not grant authority. */
export async function verifyPortfolioRelease(expected: unknown, packet: unknown, reader: Reader, now: number) {
  if (!exact(expected, keys) || !match(expected.project, /^[a-z0-9][a-z0-9-]{0,119}$/) || !match(expected.repo, /^[\w.-]+\/[\w.-]+$/) || !match(expected.head, /^[a-f0-9]{40}$/) || !match(expected.artifact, /^[a-f0-9]{64}$/) || !Number.isSafeInteger(now) || typeof reader !== 'function') return result('blocked');
  const identity = Object.freeze({ project: expected.project, repo: expected.repo, head: expected.head, artifact: expected.artifact });
  if (!exact(packet, [...keys, 'gates', 'evidenceTrust', 'authority', 'activation']) || !same(packet, identity) || packet.evidenceTrust !== 'adapter_reported_only' || packet.authority !== 'none' || packet.activation !== false || !exact(packet.gates, phases) || phases.some(p => (packet.gates as Record<string, unknown>)[p] !== 'pass')) return result('blocked');
  const receipts: string[] = [];
  try {
    for (const phase of phases) {
      const w = await reader(identity, phase);
      if (!exact(w, [...keys, 'phase', 'outcome', 'observedAt', 'evidence']) || !same(w, identity) || w.phase !== phase || w.outcome !== 'pass' || typeof w.observedAt !== 'string' || !match(w.evidence, /^[a-f0-9]{64}$/)) return result('blocked');
      const t = Date.parse(w.observedAt);
      if (!Number.isFinite(t) || new Date(t).toISOString() !== w.observedAt || t > now || now - t > 300_000) return result('blocked');
      receipts.push(w.evidence);
    }
  } catch { return result('blocked'); }
  return result('observations_matched', Object.freeze(receipts));
}
