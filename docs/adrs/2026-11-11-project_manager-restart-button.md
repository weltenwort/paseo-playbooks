# Project Playbooks Manager: a button to start a new session

## Status

Accepted

## Context

A Project Playbooks Manager was replaced only by the plugin, when its context passed `project_manager.session.restart_above_tokens`. A human who wanted a fresh session (stuck, wrong direction, stale context) had no way to ask for one.

## Decision

- New RPC `project_manager.restart` (`{ workspaceId }`, same output as `project_manager.open`): archives the project's Project Playbooks Manager agent and launches a new one in the same hidden workspace, starting from the last hand-off the Project Playbooks Manager saved with `save_decision_ledger` (blank if none). It shares the opening lock, and clears the pending restart, hand-off request and held notices of the old agent.
- The Project Playbooks Manager column's header row gets a "new session" icon next to "open as agent tab". Pressing it once turns it into "Restart?"; pressing again restarts.
- The old agent is archived, not deleted, so its conversation stays readable in Paseo.

## Consequences

The human can restart at any time, even mid-turn; whatever the old agent had not saved in a hand-off is lost to the new session. No change to the agent tools' contract or to the automatic restart.
