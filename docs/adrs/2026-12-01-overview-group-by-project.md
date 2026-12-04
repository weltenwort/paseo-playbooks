# Overview: an optional group-by-project view of the runs

## Status

Accepted

## Context

The Playbooks overview lists the runs of every project in one list, grouped by playbook. With several
projects running at once the list is hard to scan: to see one project you pick its chip and lose the
others (issue #362).

## Decision

A "Group by project" toggle chip in the filter row of the Runs tab, **off by default**. The choice is
a host setting (`groupByProject` in the `overview` settings, default false, so existing settings load)
shared by every client, like the playbook sort.

When on, the runs are split into one collapsible section per project (expanded by default; the
collapsed state is kept for the session only). The header shows the project label and counts, each
run counted once, in the first state that fits: failed (red), needs a human (amber), waiting on
dependencies (teal, the `dependency` tone of ADR 2026-12-01-dependency-wait), running (blue). Zero
counts are not shown; paused and done runs count nowhere. Inside a section the runs are grouped by
playbook and sorted exactly as in the flat view (the playbook sort and the per-playbook run sort).

Sections order: projects with a run blocked on a human first, then those with a failed run, then the
rest by label. The project and workspace chips stay on top as filters and narrow what is grouped.
A run is placed under the project of the workspace it runs in, so the runs of a global playbook
(ADR 2026-11-28-daemon-global-playbooks) appear under their own project; there is no "Global" section.
The Needs you and Waiting sections above stay global.

## Consequences

- One more setting field, with a default; no migration.
- The grouping and counting logic is a pure module (`client/project-groups.ts`) with tests.
- Collapsing is not persisted; persisting it is a separate decision if asked for.
