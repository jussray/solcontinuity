import { verify, type KeyObject } from 'node:crypto';
import type { ReleasePhase, verifyPortfolioRelease } from './portfolio-release-verification.js';

export type ReleaseEvidenceSource = Readonly<{ endpoint: string; publicKey: KeyObject }>;
const phases = ['local_test', 'ci_check', 'source_inspection', 'deployment_observation', 'runtime_observation'] as const;
const maxBytes = 16384;

/** Sources must be independently provisioned by the operator, never supplied by a release packet. */
export function createSignedReleaseReader(sources: Readonly<Record<ReleasePhase, ReleaseEvidenceSource>>, request: typeof fetch = fetch): Parameters<typeof verifyPortfolioRelease>[2] {
  const configured = new Map<ReleasePhase, ReleaseEvidenceSource>();
  for (const phase of phases) {
    const source = sources[phase];
    const url = new URL(source.endpoint);
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search || source.publicKey.type !== 'public' || source.publicKey.asymmetricKeyType !== 'ed25519') throw new Error('Invalid release evidence source');
    configured.set(phase, { endpoint: url.href, publicKey: source.publicKey });
  }
  return async (identity, phase) => {
    const source = configured.get(phase);
    if (!source) throw new Error('Unknown release phase');
    const url = new URL(source.endpoint);
    for (const [key, value] of Object.entries(identity)) url.searchParams.set(key, value);
    url.searchParams.set('phase', phase);
    const response = await request(url, { method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000), headers: { accept: 'application/json' } });
    if (!response.ok || !response.body) { await response.body?.cancel(); throw new Error('Release evidence unavailable'); }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > maxBytes) { await reader.cancel(); throw new Error('Release evidence too large'); }
        chunks.push(part.value);
      }
    } finally { reader.releaseLock(); }
    const envelope: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope) || Object.keys(envelope).length !== 2 || !('payload' in envelope) || !('signature' in envelope) || typeof envelope.payload !== 'string' || typeof envelope.signature !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(envelope.signature) || !verify(null, Buffer.from(envelope.payload), source.publicKey, Buffer.from(envelope.signature, 'base64'))) throw new Error('Invalid release evidence signature');
    return JSON.parse(envelope.payload) as unknown;
  };
}
