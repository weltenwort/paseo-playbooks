# Revert the Playbooks sidebar

## Status

Accepted. Supersedes [Playbook status in the sidebar](2026-12-08-playbook-sidebar.md).

## Context

The dedicated Playbooks sidebar and its workspace visibility changes were introduced together in PR #416. The project is reverting that release's changes.

## Decision

Restore the previous Playbooks navigation, workspace visibility, and YAML behavior. The earlier decisions on hidden playbooks and background fan-out workspaces apply again.

## Consequences

The Playbooks overview remains available through its sidebar header item. The `hidden` and `fanout.background` settings take effect again for new loads and launches. Existing workspace visibility is preserved. The restored behavior ships as v0.218.1.
