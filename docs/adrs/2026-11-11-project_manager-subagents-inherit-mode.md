# Project Playbooks Manager subagents inherit the Project Playbooks Manager's mode

Status: Accepted

Refines `2026-11-11-project_manager-subagents-mode.md`, whose default of "no mode" it replaces.

## Context

Subagents created without a mode got the provider's default in Paseo, which for Claude only allows Read, Glob
and Grep without asking. Users reported Project Playbooks Manager subagents stuck with those tools while the Project Playbooks Manager itself ran
in `bypassPermissions`.

## Decision

- When `project_manager.subagents.mode` is unset, the subagents' mode is the Project Playbooks Manager's own `project_manager.mode`.
- An explicit `project_manager.subagents.mode` still wins.
- When neither is set the plugin sends no mode, as before.
- The rest of the earlier ADR (validation, prompt-based application) is unchanged, so it stays Accepted.

## Consequences

- A Project Playbooks Manager in `bypassPermissions` now creates `bypassPermissions` subagents unless told otherwise; set
  `subagents.mode` to restrict them.
- Projects that set `project_manager.mode` and relied on subagents keeping the provider default see a change.
