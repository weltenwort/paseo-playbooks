# A project can switch the global library off

## Status

Accepted

## Context

`docs/adrs/2026-11-28-daemon-global-playbooks.md` loads the daemon's playbook library into every project. The project's own `default` repository and its profiles can each be turned off per project, but the library had no such switch.

## Decision

`profiles.projects.<project>.global: false` in the user config hides the `@global` library for that project. It is on unless that key is exactly `false`, like `default`. The Profiles tab shows an `@global` row, only while the library holds at least one playbook, and toggles the key through the same RPC as profiles. The library stays a single flat folder: it has no profiles of its own.

## Consequences

A project that turns the library off cannot start `@global:<id>` playbooks; runs already started are unaffected. Git ref exports still never include the library.
