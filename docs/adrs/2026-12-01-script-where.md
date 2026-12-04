# script.where: choose where a script step runs (daemon or workspace)

## Status

Accepted. Refines `docs/adrs/2026-12-01-workspace-metadata.md` (a run's workspace can be a sandbox).

## Context

A live proof on a daemon with a kubernetes-sandbox workspace showed that playbook script steps run on
the daemon, not in the pod: only agents and terminals run in the sandbox. Paseo's SDK 0.18 lets a
launcher plugin wrap commands (`command.run.before`, `wrap`), but gives a plugin no way to ask for a
workspace's wrap or run a process in a workspace's execution environment.

## Decision

- A script step, a stage's admit script and their polls accept `where: daemon|workspace`, in their
  block: `script: { run, poll, where }` and `queue: { admit: { script, poll, where } }`. Default
  `daemon`: no existing playbook changes. Strict block form: a flat `where`, or one in another
  block, fails at load. There is no script block in `defaults/main.yaml`, so no default there.
- `where: workspace` resolves its script only from the run's worktree or workspace, never from the
  daemon's refreshed run-scripts copy nor an absolute path (a global playbook folder): the loader
  refuses a global-folder script and the runtime fails the check with a clear error. The pod mounts the
  worktree at the same absolute path.
- Until the primitive exists, `where: workspace` cannot run elsewhere. One module, `server/workspace-exec.ts`
  (`runInWorkspace`), starts the process; it falls back to a daemon spawn and records once per attempt
  (per admission for an admit script), in the check's output, that `where: workspace` was requested but ran on
  the daemon because this Paseo offers no workspace exec primitive.
- The day the primitive lands, only that module changes, and `requirements.paseo` and the SDK move to the
  release that has it (>= 0.18). They are not bumped now.

## Consequences

- Run state: the loaded step gains `where` and a stage's `admit` gains `where`, both optional, so older
  run files load.
- An author can write the intent today; nothing runs in the pod until Paseo ships the primitive, and
  the check's output says so.
- Documented in the README details, the reference and the skill: scripts run on the daemon today; only
  agents and terminals run in a sandbox pod.
