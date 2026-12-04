# An unreadable checkout is an infrastructure error, not a violation

## Status

Accepted. Refines `2026-11-09-isolation-worktree.md`, `2026-11-09-run-isolation-worktree.md` and
`2026-12-01-cleanup-violation-keeps-and-timer.md`.

## Context

The readonly and isolation guards compare `git rev-parse HEAD` plus `git status` taken at the start of a
step with the same read at its end. A read that failed returned "the checkout could not be read", which
the guard reported as a change: on an overloaded host or a slow NFS this failed a step (and the run) with
a false `readonly_violation` / `isolation_violation`, and the end-of-run sweep could keep the worktree for
a violation that never happened. A failed read at the start silently skipped the guard.

## Decision

1. `checkoutSnapshot` bounds each git read to 30 s (`CHECKOUT_READ_TIMEOUT_MS`) and tries the pair 3 times,
   waiting 200 ms then 600 ms (`CHECKOUT_READ_BACKOFF_MS`). A real change is never retried: it is only
   found by a read that succeeded.
2. If the end-of-step read still fails, the attempt fails as an infrastructure error: history event
   `infra_unreadable_checkout`, detail `the checkout could not be read` (unchanged text), attempt
   `infraFailure: "infra_unreadable_checkout"`, report summary starting `infrastructure error
   (infra_unreadable_checkout)`. It is never recorded as `readonly_violation` or `isolation_violation`,
   and a real violation found by another check wins over it.
3. Such an attempt is retried without using one of the step's `retries` (3 per step at most, then the
   step's retries apply as usual).
4. The end-of-run sweep never records a violation keep for an unreadable checkout; a worktree already kept
   for a violation stays kept until a sweep can read the checkout.
5. A starting snapshot that cannot be read (after the same retries) leaves the attempt without a readonly
   guard: history event `guard_not_armed`, attempt `guardUnarmed: true`. The guard is not armed late: a
   snapshot taken at the end of the step could not tell what the step changed.

## Consequences

- A sweep keying on the detail `the checkout could not be read` keeps working; the machine-readable marker
  is the event type `infra_unreadable_checkout` / attempt `infraFailure`.
- A host whose checkout stays unreadable retries a step 3 extra times, then the step's retries apply.
- Gap: a step whose starting snapshot could not be read is not checked for readonly changes.
- The isolation guard's baseline taken at run start also uses the retrying read; if it still fails the
  isolation guard is off for the run (as before).
