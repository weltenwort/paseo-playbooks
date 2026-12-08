# Archiving a run's workspace ignores unpushed commits

## Status

Accepted. Supersedes the "no unpushed commits" safeguard of
[2026-11-18-archive-run-workspaces](2026-11-18-archive-run-workspaces.md),
[2026-11-20-auto-archive-runs](2026-11-20-auto-archive-runs.md),
[2026-11-23-auto-archive-failed-run-workspaces](2026-11-23-auto-archive-failed-run-workspaces.md),
[2026-11-23-auto-archive-leftover-agents](2026-11-23-auto-archive-leftover-agents.md) and
[2026-12-01-archived-manager-archives-failed-workspace](2026-12-01-archived-manager-archives-failed-workspace.md)
(each Status points here for that rule only).

## Context

`unsavedWork` kept a run's workspace when `git log --branches --not --remotes` found a local commit no
remote has. Run workspaces are scratch space; the PR branch is what matters. Archived runs piled up with
workspaces kept only for this reason.

## Decision

- A run's workspace is archived (archive_run, `archive_after`, `auto_archive`, the failed-run sweep, an
  archived manager) with or without unpushed commits.
- **Uncommitted changes (untracked files included) still keep the workspace.** They exist nowhere else and
  are lost for good; committed work stays in git objects and on the branch, so archiving loses nothing.
- Unchanged: never the project's root checkout, never a workspace the run did not create, no running
  agent, no other active run in it, no agent that is not the run's.
- Out of scope: the Project Playbooks Manager subagent workspace archive (ADR 2026-11-18-project_manager-subagent-workspace-archive)
  keeps its unpushed check, and run worktree removal still keeps the *branch* that holds unpushed commits.

## Consequences

- `workspaceReason` no longer says "commits that are not pushed" for runs; only "uncommitted changes".
- Unpushed commits remain reachable through the branch (not deleted), but nothing warns about them.
