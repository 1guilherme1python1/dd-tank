import type { MatchClock } from "../src/match/MatchManager.js";

/**
 * Relógio falso: os timers só disparam quando o teste chama advance(ms).
 * Não é um arquivo de teste (não casa com test/*.test.ts), só um auxiliar.
 */
export class FakeClock implements MatchClock {
  private t = 1_000_000;
  private next = 1;
  private readonly timers = new Map<number, { at: number; fn: () => void }>();

  now(): number {
    return this.t;
  }

  setTimeout(fn: () => void, ms: number): unknown {
    const id = this.next++;
    this.timers.set(id, { at: this.t + ms, fn });
    return id;
  }

  clearTimeout(handle: unknown): void {
    this.timers.delete(handle as number);
  }

  /** Quantos timers ainda estão agendados. */
  get pending(): number {
    return this.timers.size;
  }

  /** Avança o tempo, disparando os timers vencidos na ordem em que vencem. */
  advance(ms: number): void {
    const target = this.t + ms;
    for (;;) {
      let dueId: number | null = null;
      let dueAt = Infinity;
      for (const [id, timer] of this.timers) {
        if (timer.at <= target && timer.at < dueAt) {
          dueId = id;
          dueAt = timer.at;
        }
      }
      if (dueId === null) break;
      const timer = this.timers.get(dueId)!;
      this.timers.delete(dueId);
      this.t = timer.at;
      timer.fn();
    }
    this.t = target;
  }
}
