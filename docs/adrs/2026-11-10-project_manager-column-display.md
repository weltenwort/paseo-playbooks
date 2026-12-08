# Project Playbooks Manager column: display of instructions, permissions and tool calls, and UI state kept across screens

## Status

Superseded by 2026-12-04-project-playbooks-manager-menu.md

## Context

In the Project Playbooks Manager column the plugin's first prompt looked like a message the human wrote, permission requests showed a raw tool id, every tool call was a full row, and leaving the Playbooks screen lost the open flag, the tab and the draft.

## Decision

- The first user message that starts with the Project Playbooks Manager prompt (`shared/project_manager-marker.ts`) renders as one closed "Instructions sent to the Project Playbooks Manager" line. The prompt no longer asks the agent to rename itself.
- Permission requests read as a sentence (`client/project_manager/describe.ts`); "Allow always" sends the request's own `suggestions` as `updatedPermissions`.
- Consecutive tool calls collapse into one line with a status dot.
- `project_manager.list` output gains `needYou` (gates waiting for a human in the project's non-archived runs), defaulting to 0 so older readers stay valid. A status strip shows "n need you · m working".
- The column's open flag, tab, added projects, width and drafts live in a module-level store (`client/project_manager/ui-state.ts`), in session only.

## Consequences

State survives navigation within a session, not a reload. The RPC change is backward compatible.
