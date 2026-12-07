/** Opt-in, in-memory aggregates. Callers can record only fixed event names and durations. */
export const DIAGNOSTIC_EVENTS = [
  "pack-prepare-chunk",
  "pack-ready",
  "pack-failure",
  "pack-retry",
  "lookup",
  "lookup-overrun",
] as const;

export type DiagnosticEvent = (typeof DIAGNOSTIC_EVENTS)[number];

interface Aggregate {
  count: number;
  totalMs: number;
  maxMs: number;
}

export interface DiagnosticsSnapshot {
  readonly schemaVersion: 1;
  readonly events: readonly {
    readonly event: DiagnosticEvent;
    readonly count: number;
    readonly totalMs: number;
    readonly maxMs: number;
  }[];
}

export class LocalDiagnostics {
  private enabled = false;
  private readonly aggregates = new Map<DiagnosticEvent, Aggregate>();

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.clear();
  }

  record(event: DiagnosticEvent, elapsedMs = 0): void {
    if (!this.enabled) return;
    const duration = Number.isFinite(elapsedMs) ? Math.max(0, Math.round(elapsedMs * 100) / 100) : 0;
    const aggregate = this.aggregates.get(event) ?? { count: 0, totalMs: 0, maxMs: 0 };
    aggregate.count += 1;
    aggregate.totalMs = Math.round((aggregate.totalMs + duration) * 100) / 100;
    aggregate.maxMs = Math.max(aggregate.maxMs, duration);
    this.aggregates.set(event, aggregate);
  }

  snapshot(): DiagnosticsSnapshot {
    const events = DIAGNOSTIC_EVENTS.flatMap((event) => {
      const value = this.aggregates.get(event);
      return value ? [Object.freeze({ event, ...value })] : [];
    });
    return Object.freeze({ schemaVersion: 1, events: Object.freeze(events) });
  }

  preview(): string {
    return JSON.stringify(this.snapshot(), null, 2);
  }

  clear(): void {
    this.aggregates.clear();
  }
}

export function monotonicNow(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}
