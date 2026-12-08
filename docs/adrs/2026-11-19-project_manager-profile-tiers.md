# Project Playbooks Manager profiles and tier fallback

## Status
Accepted

## Context
Project Playbooks Manager settings lived outside profiles and duplicated the provider choices already expressed by tiers. A provider quota could leave the coordinator unavailable despite an available fallback.

## Decision
Search active profiles, sorted by id, for `project_manager/` before the existing top-level locations. The first wins; report competing folders as warnings. Resolve `project_manager: { tier }` and `project_manager: { subagents: { tier } }` against the containing repository's `defaults/main.yaml`, with the same restrictions on multi-entry tier overrides as role agents. Profile `agent_rules` apply to the Project Playbooks Manager and its subagent briefs.

For the Project Playbooks Manager, try tier targets in order, then `providers.fallback`, skipping exhausted targets and targets blocked by the configured usage threshold. On a quota ending, replace the agent with the next available target using its saved ledger, archiving the old agent first. Exhaustion lasts `providers.exhausted_for` in memory and is shared across Project Playbooks Managers until reload. If every target is exhausted, leave the failed agent visible; do not loop or add background retries. Starts, explicit restarts and compaction replacements use the same selection.

Subagents remain created by the Project Playbooks Manager: its prompt supplies the selected target, alternatives and instructions to continue saved work after quota failure. Their fallback is prompt-enforced, not automatic runtime replacement.

## Consequences
Existing top-level Project Playbooks Manager files still work without tiers. Profiles can share provider policy with their coordinator. A fallback replacement retains the last saved ledger, not the full conversation; providers, modes and models must exist on the local host. Step waiting/retry policy does not become a Project Playbooks Manager retry scheduler.
