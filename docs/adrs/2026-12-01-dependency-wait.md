# A dependency wait: a "waiting" state with its cause, apart from running and paused

## Status

Accepted

## Context

A pr-to-prod run can sit an hour or more in a script step (`wait_deps_early`, `merge.wait_deps`)
that polls until other PRs, hence other runs, are merged. The run showed as blue "running" in the
sidebar and the panel, counted against the step limit, and the warden's slow-step check flagged it:
all three misleading, since the step is a script that burns no tokens and has nothing to do but wait.
"Paused" is not the answer either: it means stopped on purpose (a human, or the burn-rate limiter).

## Decision

**Declaring it (YAML).** A block under `script`, as the format rule asks:

```yaml
- id: wait_deps_early
  script: { run: wait_deps.sh, poll: 1m, wait: { kind: dependency } }
```

`wait` is strict (`kind` is the only key, `dependency` the only value; a new kind of wait gets its
own value) and needs `poll`: a wait is a script that says "not yet" (exit 75) until its blockers are
done. It applies to a script step only; on another kind the strict block refuses it.

**Reporting the blockers (script contract).** The blocker set is dynamic (PRs are added and merged
while the step waits), so the script reports it on each "not yet" poll (exit 75), as marker lines on
stdout, one per blocker:

```
blocked_on: pr:67
blocked_on: pr:owner/repo#68
blocked_on: run:run_6b4d20
```

Grammar, per line: `blocked_on:`, optional spaces or tabs, `pr` or `run`, `:`, a ref of one or more
non-whitespace characters, optional trailing whitespace. A line must start with `blocked_on:` (no
leading space). A `pr` ref is a number or `owner/repo#n` (shown `PR #67`, `PR owner/repo#68`); a `run`
ref is a run id. Typed so the UI can link them and the plugin can recognise a run. Any other line is
ordinary output; duplicates are merged; at most 20 are kept. Markers are read only on exit 75: any
other exit ends the wait (success completes the step, failure fails it, as before). Why markers and
not JSON: they sit with the script's other output, one `echo` per blocker, no quoting, and a bad line
costs one blocker, not the whole report. Why not a static `wait: { on: [...] }`: it cannot name PRs
the script finds itself.

**No blocker known: before the first poll, and when a poll prints none.** The step is waiting only
while its latest check named at least one blocker. The first check starts at once and has named
nothing yet, so until it ends the step is ordinary running work. A later "not yet" check that prints
no marker means the wait is over: the blockers are done and the script is only finishing (re-checking
until it exits 0), so the step goes back to plain running, and the run with it. A script that needs a
wait with no nameable blocker should name one; it is not a wait otherwise.

**Run state.** Each script attempt gets `dependencyWait: { since, checkedAt, blockers } | null`
(default null, so older run files load). It is set on a "not yet" of a `wait` step that named a blocker, refreshed on
every poll (`since` kept), and cleared when the attempt ends. The run-level state is derived, never
stored (a restart sees the same answer): `runDependencyWait(run)` is non-null when the run is active
and not paused, has no open gate, no ready, queued or reported step and no running after-task, and
every running step is in a dependency wait. A run that also has an agent working is just running.
`RunSummary` carries the derived value and a per-step flag. It is separate from `pausedAt` and from
`rateHold`: a run can be waiting and rate-held (both causes show), and pausing it shows "paused".

**Accounting.** `runningStepCount` (the step limit) does not count a step in a dependency wait. The
slow-step warning (`step.slow`, the panel badge and the warden's `slow` check, which all read
`slowSteps`) never fires for a step in one: its elapsed time is null while it waits. The warden's
other checks are unchanged (a script that polls is work: `stalled` does not apply).

**Noticing a blocker ending.** When a run ends, every dependency wait that lists it as a `run`
blocker runs its check now, instead of at its next poll. `wake_on` still covers other events.

**UI.** One new semantic tone, `dependency`, in both surfaces: the sidebar state badge (a link icon
and "waiting on <blockers>", ellipsized, the row's colour teal), the run tabs and dots, the run
cards' status line ("Waiting on PR acme/app#67: wait_deps"), the graph node of the step (teal, not
pulsing, blockers named). Blue stays running, amber waiting on a human or a slot, violet paused or
held, green done. Not colour alone: its icon is a link, never the spinner or the pause. Colour:
`#46c2cb` on dark, `#0b7285` on light. A classic teal (`#2dd4bf`) is only ΔE 24 (CIE76) from the
done green `#3ecf8e` in dark; the muted cyan-green is 42 from it and 57 from the running blue (light:
53 and 60), with 6.5:1 and 4.2:1 contrast on the panel surfaces. So the soft indigo fallback was not
needed.

## Consequences

- The monorepo playbooks adopt it in a second change: add `wait: { kind: dependency }` to
  `wait_deps_early` and `merge.wait_deps` and have their scripts print `blocked_on:` lines.
  Until then nothing changes for them.
- `RunSummary` and `Attempt` gain fields with defaults; no migration.
- Status lanes, dots and the tab order gain a `dependency` tone after "running" and before "paused".
- A dependency wait still holds its workspace and its `concurrency` slot: it is a live run, only
  described and counted for what it is. Releasing the reservation is a separate decision.
- Links from the UI to the PR or run are not drawn yet: refs are typed so they can be.
