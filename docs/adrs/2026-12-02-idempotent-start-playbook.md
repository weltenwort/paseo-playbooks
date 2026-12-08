# Idempotent `start_playbook`

## Status

Accepted

## Context

An agent started several `ship` runs in a row with `start_playbook`. Some calls came back as MCP
timeouts, yet the runs existed. The call awaits, in order: playbook load and validation,
`git` ref read, `workspaces.create` (a kubernetes-sandbox pod start, an image pull, the worktree setup
script: tens of seconds to minutes, and the dominant cost by far; every other awaited step is a daemon
round trip of milliseconds to a few seconds), a fast-forward of the new workspace, and the manager agent
creation. The MCP client gives up after its own tool timeout while the plugin carries on. The
`@getpaseo/plugin` tool context offers `{ agent, paseo, signal }` only: there is no progress or
keepalive channel, so a client with a progress-aware timeout cannot be helped. No timing of the
tool return is recorded in the run, so the split above is read from the code, not measured.

A duplicate guard already existed (active run with the same inputs, or a reservation), but the
reservation was added only AFTER `workspaces.create` returned, so a retry made during that window
created a second workspace and a second run (two `pr-to-prod` runs for one PR). `startPlaybookElsewhere`
(a manager's `newWorkspace: true`) had no guard at all. The guard also answered with an error, so the
caller could not tell "refused" from "failed".

## Decision

- The run id of a start in a new workspace is chosen before the workspace is created and registered
  in memory ("in flight") for the project, playbook and inputs. The duplicate guard now covers three
  states: an active run, a reservation (run record not created yet) and a start in flight.
- A duplicate is no longer an error: `start_playbook` returns the existing run (`runId`, `status`,
  `workspaceId` when known, `reused: true`, `reason: "same_inputs"`) and starts nothing. "Identical inputs"
  means equal canonical JSON (object keys sorted at every level) of the inputs after defaults are
  applied, for an active (not ended) run of the same playbook in the same project. Ended runs are
  not reused. Applies to all three non-reserved paths (isolated in place, workspaceId or Project Playbooks Manager,
  manager `newWorkspace: true`). The duplicate check runs before the concurrency check.
- New parameters: `allow_duplicate: boolean` (start another run anyway) and `request_id: string`
  (1 to 200 chars). Within 10 minutes (memory, per calling agent) the same `request_id` returns the
  first call's outcome (waiting for it while it still runs), also with `allow_duplicate`; the same id with other
  arguments (playbook, inputs, workspace, name) is refused; a failed start forgets its id.
- `forJob` and `replaces` keep the old behaviour: an identical active run is refused as an error on
  the workspace/Project Playbooks Manager path, and no check on the manager path, because the new run is attached to
  something and returning another run would link the wrong one.
- Singletons are unchanged (their pipeline run is already unique). Fan-out child starts are
  unchanged.
- The tool description, the Project Playbooks Manager and manager prompts, `docs/details.md`, the reference and the
  skill tell agents: after a timeout call `list_runs` before retrying; a retry is idempotent.

## Consequences

- A blind retry after a timeout returns the existing run instead of creating a duplicate; the
  caller learns the run id.
- Not done: acknowledging early (returning `starting` within seconds and creating the workspace in
  the background). There is no run record until the manager agent creates it from the reservation,
  and the reservation needs the workspace id. A background failure would have no run to mark failed
  and so would be silent or need a new "preparing" run state, a new failure surface, restart and
  recovery semantics and panel work. That is a larger run-state change and is left for a later ADR.
  The in-flight id and request_id already give the retry safety the early ack was meant for.
- No MCP progress notifications: the SDK exposes none.
- In-flight starts and request ids are memory only: after a plugin restart the active-run guard
  (store based) still applies, the request_id memory does not.
