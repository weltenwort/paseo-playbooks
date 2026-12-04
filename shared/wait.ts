import type { Attempt, Run } from "./types";
import { runDependencyWait } from "./types";

/**
 * Time spent in a dependency wait (ADR 2026-12-01-dependency-wait, ADR 2026-12-01-dependency-wait-timers) is not work: no timer that
 * measures how long a step or a run takes counts it. Each attempt keeps `waitedMs` (waits that are over) and the open one runs from
 * `dependencyWait.since`; the run keeps the same for the stretches where it as a whole only waited (`waitedMs`, `waitingSince`).
 */

const msOf = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const value = Date.parse(iso);
  return Number.isNaN(value) ? null : value;
};

type WaitedAttempt = Pick<Attempt, "dependencyWait" | "endedAt"> & { waitedMs?: number };

/** The ms an attempt has waited: the waits that are over, plus the open one up to `now` (or to the attempt's end). Without `now`, the closed ones only. */
export function attemptWaitedMs(attempt: WaitedAttempt, now?: number): number {
  let total = attempt.waitedMs ?? 0;
  const since = msOf(attempt.dependencyWait?.since);
  if (since !== null && now !== undefined) total += Math.max(0, (msOf(attempt.endedAt) ?? now) - since);
  return total;
}

/** The ms the attempts of a step have waited (see `attemptWaitedMs`). */
export function stepWaitedMs(step: { attempts?: readonly WaitedAttempt[] }, now?: number): number {
  return (step.attempts ?? []).reduce((sum, attempt) => sum + attemptWaitedMs(attempt, now), 0);
}

/** The ms a run has waited as a whole: the stretches that are over, plus the open one. */
export function runWaitedMs(run: Pick<Run, "waitedMs" | "waitingSince">, now: number): number {
  const since = msOf(run.waitingSince);
  return (run.waitedMs ?? 0) + (since === null ? 0 : Math.max(0, now - since));
}

/** Ends an attempt's open wait: its length goes to `waitedMs`. */
export function closeAttemptWait(attempt: Attempt, nowIso: string): void {
  const since = msOf(attempt.dependencyWait?.since);
  if (since !== null) attempt.waitedMs = (attempt.waitedMs ?? 0) + Math.max(0, Math.min(msOf(attempt.endedAt) ?? Infinity, msOf(nowIso) ?? since) - since);
  attempt.dependencyWait = null;
}

/**
 * Keeps the ledgers after any change to a run (the store calls it on each mutation): a wait left open on an attempt that is over
 * (canceled, timed out, reset) is closed, and the run's own wait starts or ends with `runDependencyWait`.
 */
export function accrueWaits(run: Run, nowIso: string): void {
  for (const state of Object.values(run.steps)) {
    for (const attempt of state.attempts) {
      if (attempt.dependencyWait && (state.status !== "running" || attempt.endedAt)) closeAttemptWait(attempt, nowIso);
    }
  }
  const waiting = runDependencyWait(run) !== null;
  if (waiting && !run.waitingSince) run.waitingSince = nowIso;
  else if (!waiting && run.waitingSince) {
    run.waitedMs = (run.waitedMs ?? 0) + Math.max(0, (msOf(nowIso) ?? 0) - (msOf(run.waitingSince) ?? 0));
    run.waitingSince = null;
  }
}
