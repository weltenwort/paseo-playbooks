# Require a readable isolation baseline before running steps

## Status

Accepted. Updates the isolation start behavior in
[the unreadable checkout decision](2026-12-02-guard-unreadable-checkout.md).

## Context

An isolated run could start after the workspace baseline read exhausted its retries.
Its history gave the manager no indication that isolation checks were disabled, and
taking a new baseline after steps started could hide changes they had already made.

## Decision

Persist a failed run and a run-level guard_not_armed event when the initial
workspace baseline is unreadable. Restart requires a successful baseline read
before the run reopens. An unreadable checkout at restart records another
guard_not_armed event and leaves the run ended.

## Consequences

The run stays visible and restartable. After checkout access is restored, the
isolation guard compares changes against the baseline captured before the
restarted run executes any steps.
