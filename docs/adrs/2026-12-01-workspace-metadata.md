# workspace.metadata: choose a plugin's workspace option from a playbook

## Status

Accepted. Extends `docs/adrs/2026-11-23-workspace-title-template.md` (same `workspace` block).

## Context

The New workspace screen lets a plugin add fields, stored as workspace creation `metadata`
(e.g. the Execution of kubernetes-sandbox: `kubernetes-sandbox.execution`). A playbook that starts
in a new workspace could not choose it. Until Paseo exposes creation options to plugins, the metadata
is the contract.

## Decision

- `workspace: { metadata: { "<key>": <value> } }`, in a playbook or `defaults/main.yaml` (keys merged,
  the playbook wins per key). Strict block, string keys, JSON values, at most 20 keys and 4096 bytes
  of JSON; anything else fails at load.
- Passed as `metadata` to `workspaces.create` for every workspace the plugin creates for a run: new
  workspace runs, fan-out children, scheduled starts (all go through `startInNewWorkspace`) and a
  singleton's pipeline workspace. Nothing is passed when unset.
- Static values: no `{input}` templates (unlike `workspace.title`); a later ADR can add them.
- No reserved keys: the plugin sets no workspace metadata itself. If it ever does, those keys are
  to be refused at load.
- No Start form field: the value is visible in the playbook file.

## Consequences

- Run state is unchanged except the loaded playbook snapshot gains `workspace.metadata` (default `{}`,
  older run files still load).
- The plugin that reads a key owns its meaning and validation (kubernetes-sandbox documents its contract
  in `docs/workspace-metadata.md`).
