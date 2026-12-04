# Burn rate limiting and off hours can be switched off per project

## Status

Accepted. Extends `2026-11-23-quota-limitation-per-project.md` and `2026-11-23-off-hours-by-project.md` (both tabs were read-only), and `2026-11-24-burn-rate-naming-and-reset.md` (the tab's controls).

## Context

The limits resolve per project from the playbook defaults and the user config, and the two tabs only showed them. Pausing the pacing or the closed hours of one project, for an urgent piece of work, meant editing `defaults/main.yaml` or the config and putting it back afterwards.

## Decision

- **A switch per project and per limit.** *Burn rate limiting* (pacing, and the step and run caps) and *Off hours* (`closed_hours`) can each be switched off for a project, from that project's row in its own tab, and switched back on. It is a manual switch with no expiry: it stays until it is switched on again.
- **An override, not an edit.** The defaults and the config are not touched, so the limits come back exactly as they were. The tabs keep showing what resolves; the row says `switched off` and the open row says what the switch does.
- **What each switch changes** (one place, `withSwitches`, applied in `limitsOf`):
  - burn rate off: no pacing, no step cap and no run cap for the project's runs, so a run held by them is released at once (the runtime looks at the runs again after a change). The project is left out of the tab's "paced by" figures. Runs of other projects still count its steps in the caps they are held by.
  - off hours off: no closed hours, so the quota's allowed-so-far no longer freezes and the warden's time clocks (and its PR check) run for the project.
- **State.** `limit-switches.json` in the plugin data directory, `{ [projectId]: ("burnRate" | "offHours")[] }`, only what is off; a missing or unreadable file means every limit applies.
- **RPC.** `quota.set_limit_switch { projectId, kind, off }`, idempotent. `quota.limitation` gains `projects[].disabled { burnRate, offHours }` (absent when nothing is off, and from an older server). Not an agent tool: a limit stays the user's to lift.
- Strings in English, French and Simplified Chinese.

## Consequences

- A switch is easy to forget and has no expiry; the row's `switched off` line is the only reminder. If that proves a problem, a later ADR can add a duration.
- Not in the playbook format, run state or the agent tools' contract.
- A project's switches apply to every run of the project, including ones already running.
