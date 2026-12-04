# A dependency wait takes no place in the playbook cap and is not counted by any timer

## Status

Accepted. Refines `2026-12-01-dependency-wait.md` (its **Accounting** section), which covered the step limit and the slow-step warning only.

## Context

A run, or a step, in a dependency wait burns nothing and is not working. The first change kept it out of the step limit
(`runningStepCount`) and out of the slow-step warning, but two things still treated it as work: the optional playbook cap
(`rate_limits.playbooks`, `admittedRunIds`) gave it a place, so a run waiting an hour on other PRs held back others; and every
duration (a step's `timeout`, the elapsed time shown on a node, the baseline of the slow-step warning, the durations `get_run` reports)
counted the waiting, so a step could time out for waiting, and a long wait made the next runs of the step look slow.

## Decision

**Places.** `admittedRunIds` leaves out a run in a dependency wait (`runDependencyWait(run)` non-null), so it takes no place in the
playbook cap and is not in the "runs active" count of the Burn rate limiting tab. Entering or leaving a wait kicks the held runs
(`kickLimits`), so a place freed by a wait is used at once. A run leaving its wait wants to start its next step through the usual
`limitVerdict`: it has started, so it is first in the queue and is admitted if a place is free; if other runs took the places
meanwhile, it is held (`playbooks`) like any run between steps, and resumes by itself. Nothing special-cases it. The step limit was
already right; quota pacing only prices agent steps and a script's wait is not one; `concurrency` slots and the workspace
reservation are not burn-rate limiting and stay held (unchanged from the first ADR).

**Time.** Waiting time is kept apart, never counted in a duration:

- Each attempt has `waitedMs` (the waits that are over); the open one runs from `dependencyWait.since`. The run has `waitedMs` and
  `waitingSince` for the stretches where it as a whole was in a dependency wait (`runDependencyWait`). Defaults 0 and null, so older run
  files load. The store keeps both ledgers (`accrueWaits`, shared/wait.ts, on every mutation); a wait that ends without being
  cleared (the run is canceled, the step times out or is reset) is closed there. A check that names no blocker closes the attempt's wait.
- A step's `timeout` counts from the start plus `waitedMs`; no timeout timer is armed while the attempt waits (and `onTimeout` ignores
  a firing during a wait), and one is armed again when the wait ends. There is no run-level timeout.
- `elapsedMs` (slow-step warning, its baseline samples, warden `slow`) subtracts `waitedMs`; the summary's steps carry it.
- UI: the node's and the sheet's "running for", and a collapsed block's, leave the waits out (frozen while waiting); the sheet adds
  "<duration> waiting on dependencies". `get_run` reports `durationMs` without the waits and `waitedMs` beside it, per step attempt and
  for the run.

**Left as they are.** The warden's `stalled` (needs no running step) and `held` checks, and `stale_definition` (the age of the
pinned definition, not how long the run takes) are not durations of work. Learned step durations for pacing are agent attempts only.

## Consequences

- `Attempt`, `Run` and the summary's steps gain fields with defaults; no migration.
- A block's elapsed time sums the waits of its steps, clamped at 0: parallel waits inside one block overlap, so it can read short.
- A wait is measured from the check that first named a blocker to the one that no longer does or to the step's end, so the poll
  interval after the last "not yet" counts as waiting.
