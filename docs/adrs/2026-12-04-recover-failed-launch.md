# Recover a failed standalone launch in its worktree

## Status

Accepted

## Context

A sandbox can reach Ready after Codex gives up waiting for its setup. If manager creation fails after the plugin reserves the run ID, identical starts return the reservation indefinitely. Restarting a run requires a saved run record. Reloading the plugin loses the reservation but keeps the worktree and its run-specific branch.

## Decision

Add a same-project `recover_launch` tool for an operator-confirmed failed standalone launch. Require the exact run ID, original worktree, playbook, and inputs. Check the branch, in-flight starts, saved runs, fan-out state, and all workspace agents before creating a manager. Reuse an existing reservation when available. After a reload, reconstruct it from the verified checkout and supplied inputs. Create a manager with a stable creation key, write the run via the normal start path, then hand the saved run to that manager.

## Consequences

The original workspace and run ID can be reused after a cold-start failure. Operators must verify that the launch has settled, the sandbox is Ready, and the original definition and inputs are available before recovering a launch whose reservation was lost. After a reload, use this path only for standalone launches with default launch settings since the worktree branch does not encode the caller's launch options or attachments. A retry can reuse the sole idle, unassigned manager carrying this recovery's label. An unrecognized or busy agent blocks recovery. If handoff fails after persistence, the normal saved-run restart path applies. The run adopts the existing workspace, which remains outside the plugin's automatic workspace archival.
