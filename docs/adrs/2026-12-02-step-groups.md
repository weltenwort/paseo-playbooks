# Step groups: presentation-only `groups` in the playbook spec

## Status

Accepted

## Context

A playbook with 20 or 30 steps (a babysit loop with its merge and rework steps, say) is unreadable as columns in the Runs
panel and as nodes in the graph, and the only way to group steps today is to move them into a sub-playbook: a second file,
inputs and outputs to wire, concurrency slots and loop-counter resets that the author did not ask for
(ADR 2026-11-09-block-loop-reset). The request (approved through the Playbooks Project Playbooks Manager) was optional "blocks" that group steps
without creating a playbook, presentation only.

## Decision

1. **The key is `groups`, not `blocks`.** "Block" already means an expanded sub-playbook in this repository: `Playbook.blocks`
   (run snapshots and summaries), the frames and folding of the graph (ADR 2026-11-13-collapsible-sub-playbooks), the block
   concurrency slots, `goto` to a block, the loop reset above, and the Runs panel columns of ADR 2026-12-02-collapsible-runs-panel.
   A new top-level `blocks:` would be a second, different thing under the same word, with the same runtime field name. The
   presentation concept is called a group everywhere: YAML `groups`, `Playbook.groups`, summary `groups`.
2. **Canonical form: top-level `groups: [{ id, title?, steps: [ids] }]`.** A step-level `group: <id>` was rejected: contiguity is
   a property of the list, which a per-step field makes easy to break silently and impossible to state in one place; the title
   would need a second declaration; and the step schema is shared by after-tasks, sub-playbook steps and fan-out children, where
   a group means nothing. `groups` is a block under its own key (skill `extend-playbook-format`: "block first"); `id` and `steps`
   are the group's own fields, `title` is optional (default: the id, capitalised, like a step title).
3. **Presentation only.** Nothing in the engine, the runtime, the loader's graph checks or the run state reads `groups`. In
   particular a group is **exempt from the block-loop-reset rule**: that rule resets counters for transitions whose source is
   inside a sub-playbook's `prefix.` step ids when a goto enters it from outside; a group adds no prefix, so a goto entering a
   group from outside resets nothing and `max_loops` keeps its meaning. Gotos into the middle of a group, backward gotos across
   groups, `needs` across groups, `when`-skipped steps ("skipped counts as done") and `end` are as without groups. Tests run the same
   playbook with and without groups and compare every transition, status, loop counter and gate.
4. **A group may hold a `playbook:` step plus plain steps** (a merge step and its rework steps, say); the loaded group lists the run
   step ids, a `playbook:` step standing for all the steps it expanded into. The panel shows the group as one block; the
   sub-playbook inside it is not a second block.
5. **Contiguity is file order only**: the group's steps are consecutive entries of the `steps` list as written, listed in that
   order, whatever the graph says. One level, no nesting; after-tasks cannot be members.
6. **Validation (load and `validate_playbooks`)** refuses: `groups: duplicate group id "x"`; an invalid id; `groups.x: the id is also
   a step id: name the group differently` (the id is the key of the folded column, shared with sub-playbook prefixes, which are
   step ids); `groups.x: no steps (a group lists at least one step)`; `groups.x: unknown step "s" (a group lists steps of `steps`,
   not after-tasks)`; `groups.x: step "s" is listed twice`; `groups.x: step "s" is already in group "y"`; `groups.x: steps must be
   listed in the order of the `steps` list (...)`; `groups.x: not contiguous: "b" sits between "a" and "c" in the steps list`;
   unknown keys in a group.
7. **Where it shows.** `Playbook.groups` (default `[]`, so older run files and playbooks without it load unchanged) is in the run
   summary the panel reads. The Runs panel folds a group into one column with the same mechanism, state rule and persistence as a
   sub-playbook block (worst state: failed, waiting on a human or a slot, running, dependency wait, paused, done; a gate or a
   failure inside is never hidden); a group that holds a whole sub-playbook is one column. The graph labels each node with its group's
   title. The graph does not fold or frame groups (frames are keyed on sub-playbook prefixes): a later ADR can.

## Consequences

- One new optional top-level key and one new field in run snapshots and summaries, both with defaults; no breaking change.
- Authors use groups for readability and sub-playbooks for reuse, concurrency and loop-reset semantics: the skill says which.
- Older plugin versions ignore `groups` in a playbook file (unknown top-level keys are not refused there).
