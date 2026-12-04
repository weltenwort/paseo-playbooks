# An archived manager ends keep_failed_workspace

## Status

Accepted, except the unpushed-commits keep: Superseded by [2026-12-01-archive-ignores-unpushed-commits.md](2026-12-01-archive-ignores-unpushed-commits.md). Supersedes [failed run workspaces](2026-11-23-auto-archive-failed-run-workspaces.md) for its rule that a
restartable failed run's workspace is kept for the whole `keep_failed_workspace` period whatever happens to its manager.

## Context

A human archived the manager agent of a failed run, but the run's workspace stayed until the 24h
`keep_failed_workspace` sweep. Archiving the manager says the run is no longer wanted, so keeping
its workspace is clutter.

## Decision

- While the manager is alive, `keep_failed_workspace` applies as before.
- Once the manager agent is archived **by someone other than the plugin's own `auto_archive`**
  (a human, another agent), the held workspace is archived by the next `autoArchiveFailedWorkspaces`
  sweep, without waiting for the period.
- The manager archived by `auto_archive` itself (`run_auto_archived` "with its manager") does not count:
  that archive is what starts the keep period, so counting it would make the option meaningless.
- Safeguards are unchanged: the `workspace.archive_with_run` checks (no uncommitted or unpushed work,
  no running agent, no other active run), only a workspace the run created, never the root checkout.
- The manager's state is looked up at most every 10 minutes per held run.

## Consequences

- A failed run's workspace may now be archived before it can be restarted in place; restarting needs a new workspace.
- One extra agent lookup per held failed run per 10 minutes.
