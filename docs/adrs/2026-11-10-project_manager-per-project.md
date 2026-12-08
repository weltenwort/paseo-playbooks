# One Project Playbooks Manager per project, defined by a `project_manager/` folder

Status: Accepted

Supersedes `2026-11-10-project_manager.md`. Refines `2026-11-10-project_manager-chat-column.md` (the column stays; it gets tabs).

## Context

The first Project Playbooks Manager was one agent for the whole host, in an empty hidden directory, with a prompt of its own.
That does not match the plugin's model: playbooks, roles and defaults belong to a repository, are versioned
with it and reviewed in pull requests. A host-wide Project Playbooks Manager reads the configuration of no repository, cannot
see a project's files, and has nothing a team can share.

## Decision

- **One Project Playbooks Manager per project.** It is defined by a `project_manager/` folder inside the playbooks folder, beside
  `roles/` and `defaults/`: `project_manager/project_manager.yaml` with `project_manager: { provider, model, mode, thinking,
  watch }` (all optional, unknown keys are errors) and `project_manager/instructions.md` (the repository's rules,
  appended after the built-in coordinator prompt; when present it must not be empty). A project without a
  `project_manager/` folder has no Project Playbooks Manager.
- **No clash with playbook ids.** The Project Playbooks Manager is a folder, so it never takes a playbook id: a playbook
  `project_manager.yaml` in the playbooks folder and `project_manager/project_manager.yaml` coexist. No name is reserved.
- **Where it runs.** In a hidden background workspace (`background: true` only; the host removed public
  `internal` workspaces) whose directory is the project root, so it can read the repository and its
  playbooks. It keeps no shell or file tools (Claude: `Bash`, `Edit`, `Write`, `NotebookEdit` disallowed)
  and sends subagents, created in the project's workspaces, to change anything; they open pull requests that
  a human merges. `project_manager.json` maps `projectId` to `{ workspaceId, agentId }`; the host-wide single record
  of the earlier version is ignored.
- **Events.** On creation the plugin subscribes it to `project_manager.watch` (default `gate.escalated`,
  `run.failed`, `run.manager_lost`), delivery `idle`, filtered to its project: every oversight event payload
  now carries `projectId`, so a subscription can filter on it. Other agent tools (`list_gates`, `list_runs`)
  still list every project's runs; the prompt tells it to act only on its own project's.
- **Tools.** A Project Playbooks Manager agent gets only the common tools, never a manager's, although its workspace holds
  playbooks.
- **UI.** The Project Playbooks Manager column of the Playbooks screen has one tab per project that has active runs or an
  already-created Project Playbooks Manager, and a far-right "+" tab to add another project. A project with no `project_manager/`
  folder shows what a Project Playbooks Manager is, a guide link, and "Create the Project Playbooks Manager files", which writes a starter
  `project_manager/` (never overwriting). A project whose files have errors shows them. Opening a tab of a
  configured project creates or reuses its agent.
- **RPCs.** `project_manager.list` (projects with `configured`, `errors`, `agentId`, `activeRuns`), `project_manager.open`
  (by workspace id) and `project_manager.create-files` replace the host-wide `project_manager.open`.
- `validate_playbooks` also reports the Project Playbooks Manager files' errors.

## Consequences

- The Project Playbooks Manager is shared and reviewed like the playbooks. There is no host-wide view: a user who wants one
  opens several tabs.
- The agent's directory is the project root, which already has a workspace. If the daemon answers a
  directory workspace request for a path it already knows with that existing workspace, the Project Playbooks Manager agent
  lands there instead of in a hidden one; this was not verifiable without a running daemon.
- The events payload gains `projectId` (older logged events lack it, so a project filter never matches them).
- Model and mode come from `project_manager.yaml`; there is no per-user setting.
