type State = 'pending' | 'completed' | 'ambiguous';
type Decision = 'reserved' | 'duplicate' | 'pending' | 'ambiguous' | 'conflict' | 'capacity';
type Entry = { fingerprint: string; state: State; observedAt: number };

// Process-local guard only. A restart is not proof of a safe replay.
export class DeliveryTracker {
  private readonly entries = new Map<string, Entry>();
  constructor(private readonly capacity: number, private readonly completedTtlMs: number) {}
  reserve(delivery: string, fingerprint: string, now: number): Decision {
    for (const [id, entry] of this.entries) {
      if (entry.state === 'completed' && now - entry.observedAt > this.completedTtlMs) this.entries.delete(id);
    }
    const previous = this.entries.get(delivery);
    if (previous) {
      if (previous.fingerprint !== fingerprint) return 'conflict';
      return previous.state === 'completed' ? 'duplicate' : previous.state;
    }
    if (this.entries.size >= this.capacity) return 'capacity';
    this.entries.set(delivery, { fingerprint, state: 'pending', observedAt: now });
    return 'reserved';
  }
  finish(delivery: string, fingerprint: string, state: 'completed' | 'ambiguous', now: number): void {
    const previous = this.entries.get(delivery);
    if (!previous || previous.fingerprint !== fingerprint || previous.state !== 'pending') {
      throw new Error('delivery reservation mismatch');
    }
    this.entries.set(delivery, { fingerprint, state, observedAt: now });
  }
}
