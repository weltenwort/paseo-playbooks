# Runs panel: playbooks and blocks are collapsed by default

## Status

Accepted

## Context

A playbook with about 30 steps (sub-playbooks expanded into it) draws about 30 columns per run in the Runs tab, and every
playbook shows all its runs. The panel is unreadable. The graph view already folds sub-playbooks
(ADR 2026-11-13-collapsible-sub-playbooks); the runs list does not.

## Decision

1. **A playbook is one row** until the user expands it (one click on its header). The row shows the number of runs and the
   runs by state: blocked on a human (amber, with a "Needs you" badge while a gate is open), waiting for a slot (amber),
   running (blue), waiting on dependencies (teal), paused (violet), failed (red), done (green); zero counts are hidden. It also
   shows where the most recently updated live run is, and the titles of the steps waiting for a human or failed. A collapsed
   playbook therefore never hides an open gate or a failure; the "Needs you" section above is unchanged.
2. **A block is one column.** In an expanded playbook, each sub-playbook (outermost level, at least two steps) is one column,
   labelled with its title and tinted with the worst state of its steps in the rows shown. Worst order: failed, waiting
   (human gate or slot), running, dependency wait, paused, done. A run's line puts its marks on that column while one of the
   block's steps is live. A click on the label or on the block's chip unfolds it; the chip folds it again.
3. **Persistence: the host, per user.** The choice is the `expanded` field of the `overview` host setting
   (`{ playbooks: [id], blocks: ["<playbook>/<block>"] }`, default empty = everything collapsed), like `groupByProject`; a
   click shows at once, before the save lands. Keys are by playbook id, so the same playbook in two projects shares its state.
4. The logic is pure (`client/run-collapse.ts`): state of a step, run and column, worst state, group summary, columns of a
   line. The graph view's own rule (ADR 2026-11-13-collapsible-sub-playbooks) is unchanged and is not persisted.

## Consequences

- The default view changes: every playbook is collapsed until expanded. Expanded state is kept across reloads.
- One more setting field, with a default; no migration. No change to the playbook format or run state.
- The same column mechanism takes any other source of blocks (a later ADR can add presentation groups declared in the spec).
- Not verified visually when written: the layout was checked by typecheck and unit tests only.
