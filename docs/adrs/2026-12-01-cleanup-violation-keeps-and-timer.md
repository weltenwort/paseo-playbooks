# A violation keep is checked again, every keep purges its caches, and cleanup runs on a timer

## Status

Accepted. Refines `2026-11-17-worktree-auto-cleanup.md` (decisions 2 and 3).

## Context

Issue #363. A worktree kept because the original checkout changed (`2026-11-09-isolation-worktree.md`)
had no way to end: later sweeps skipped it, it kept its `.cache` and `.tmp`, and the disk-pressure rule
only covered failed runs. The cleanup phases (`cleanupEndedWorktrees`, `archiveAgedWorkspaces`) also ran
only inside a tick, so an idle daemon never archived aged workspaces or expired failed worktrees.

## Decision

1. A violation keep records `worktree.keptFor: "violation"`. Every later sweep checks the checkout
   again; once `checkoutViolationSince` returns null the worktree is removed like any other. It is
   checked before the failed-run retention rule, so a repaired checkout releases it at once.
2. A violation keep is removed, still violated, while the volume holding the worktrees is at least 85%
   used. Uncommitted changes still keep it.
3. Every keep (failed, violation, uncommitted changes) deletes `.cache` and `.tmp` at once. This
   replaces "caches included" until removal for failed runs in decision 3 of the earlier ADR.
4. A slow timer (10 minutes) runs a tick, hence the cleanup phases, even when no run is active.

## Consequences

- `worktree.keptFor` accepts `"violation"`; old runs read as before.
- The sweep runs one git check per violation keep per tick until it is repaired.
- A failed run's worktree no longer holds its caches for the 24h window.
