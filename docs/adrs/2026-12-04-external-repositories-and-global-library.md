# External repositories next to the @global library

## Status

Accepted

## Context

Two ways to share playbooks across projects were built in parallel: external repositories
(`2026-11-26-external-playbook-repositories.md`) and the daemon's `@global` library
(`2026-11-28-daemon-global-playbooks.md`, `2026-12-01-global-playbooks-per-project-toggle.md`). They now meet in
one codebase. Each fits a different use. The `@global` library is one daemon-local folder that a project can switch
off. An external repository is a versioned clone, there can be several, and a run keeps its own copy of the scripts.

## Decision

- **Both stay, side by side, each with its own rules.** `@global:<id>` keeps its prefix, its per-project switch, its
  live scripts and `RunDefinition.source: global`. External repositories keep `<id>:<playbook>`, being always on, the
  per-run script copy and `source: external`. Neither loads the other's folder. Their ids cannot clash, because an
  external repository's id cannot start with `@`.
- **Load order:** the project's `default` repository, its active profiles, then `@global`, then the external
  repositories in config order. The repository list follows the same order: `default`, `@global` (while it has
  playbooks), the profiles, then the external repositories.
- **`ProfileInfo.source` gains `global`** for the `@global` row. Only `external` rows are locked.
- **Agent tools:** an agent gets the full manager tools when its workspace has playbooks of its own, or when the
  `@global` library has some (as the global ADR's amendment says). It gets just `list_playbooks` and
  `start_playbook` when only external repositories have playbooks.
- **"The workspace's own playbooks"** (the starter, `restart_run` with `takeOver`) counts neither `@global` nor the
  external repositories.
- **`script.where: workspace`** is refused at load for a script in an external repository, as it is for `@global`.
  Both folders are on the daemon, not in the run's worktree.
- **Script lookup for a daemon-side step:** the run's own copy comes first (`refresh_scripts`, or an external
  repository's copy taken at start). Then comes an absolute path as it is (`@global`, or an external folder when
  there is no copy), then the worktree, then the workspace.
- **Verified launches** (`2026-12-05-verified-project-launch.md`): a Project Playbooks Manager's start from the
  verified origin commit records an external playbook's definition as `external`, with the clone's HEAD, as it records
  `@global` as `global`. Neither is read from that commit's tree.
- **Shared user-config writes:** every write (a profile, `default` or `@global` toggle, or a repository change)
  refuses to overwrite a file that does not parse, writes through its own temp file, then clears the parsed-config
  cache and the display cache.

## Consequences

- A user can keep a few daemon-local workflows in `@global` and a versioned catalog in an external repository.
  Turning `@global` off for a project leaves its external repositories on.
- A non-empty `@global` library gives every agent on the daemon the full manager tools, whatever the external
  repositories hold, so the reduced toolset applies only on daemons whose library is empty.
