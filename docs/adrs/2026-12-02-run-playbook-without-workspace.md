# Run Playbook for a project that has no workspace

## Status

Accepted. Changes the project list of the Run Playbook form (`docs/details.md`, Run Playbook) and the
`playbooks.list` / `runs.start` contracts.

## Context

The overview's Run Playbook form listed projects only through their workspaces (the first workspace of
each project is where its playbooks are listed and started from). A project's root checkout is not a
workspace, so on a daemon with projects but no workspace the button was disabled ("No workspaces found")
although the project registry was not empty.

## Decision

- The form's projects are the union of the workspace-derived ones and the daemon's project registry
  (`paseo.projects.list`, refreshed on `paseo.projects.subscribe`), deduped by project id; a project with a
  workspace keeps it, unchanged.
- A project with no workspace is addressed by `project: { id, root }` (with an empty `workspaceId`) in
  `playbooks.list` and `runs.start`. Its playbooks are read from the root checkout, like a workspace's
  `.paseo/plugins/playbooks/`. The server checks `id` and `root` against the registry, so a client cannot
  name an arbitrary directory.
- With no workspace, the run always starts in a **new** workspace (the existing `startInNewWorkspace`
  path, branching off the root checkout, with `workspace.metadata`). That includes `manager.mode: none`
  playbooks, which otherwise run in the current workspace: there is none, so they get a new one.
  `agentId` and `sameWorkspace` are ignored in that case.
- The Priority setting stays hidden for such a project (the burn-rate view is resolved from a workspace).
- The "no projects" message reads "No projects found" (it was "No workspaces found").

## Consequences

- Run Playbook works on a fresh daemon; no new RPC, no run state change.
- An RPC without `project` behaves as before.
- Burn-rate Priority becomes available for the project once it has a workspace.
