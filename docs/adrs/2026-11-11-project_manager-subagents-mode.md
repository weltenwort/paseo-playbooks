# Project Playbooks Manager subagents: permission mode

Status: Accepted

Extends `2026-11-11-project_manager-runtime.md` (the `project_manager.subagents` block).

## Context

`project_manager.subagents` set the provider and model of the subagents a Project Playbooks Manager creates, not their permission
mode. The Project Playbooks Manager itself calls Paseo's `create_agent`; the plugin does not create them, it only names the
provider and model in the Project Playbooks Manager's prompt.

## Decision

- `project_manager.subagents.mode` is optional: a Paseo agent mode id (`default`, `acceptEdits`, `plan`, `auto`,
  `bypassPermissions`, or a provider's own). When set, the prompt tells the Project Playbooks Manager to pass
  `settings: { modeId: "<mode>" }` to every `create_agent`.
- When unset the plugin sends no mode: nothing is inherited from the Project Playbooks Manager's own `project_manager.mode`; the
  provider's default mode in Paseo applies.
- A value that is not a string shaped like a mode id is ignored: the Project Playbooks Manager starts without it and the
  loader reports a warning (logged when the Project Playbooks Manager opens). Whether the provider knows the id is left to Paseo.

## Consequences

- The mode is applied by the Project Playbooks Manager following its prompt, not enforced by the plugin.
- Unknown-but-well-formed ids are not caught by the plugin.
