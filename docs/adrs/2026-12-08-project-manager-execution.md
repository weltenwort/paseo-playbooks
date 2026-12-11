# Execution for project managers

## Status

Accepted

## Context

A host default can route a project manager's existing checkout into a pod. The host SDK has no execution catalog for plugin-created workspaces.

## Decision

Read expiring, versioned choice catalogs published under `$PASEO_HOME/plugin-data/workspace-executions/*.json`. A choice provides a label, isolation mode, and opaque workspace metadata. Show the picker for new project managers when multiple choices are available. Apply a sole choice automatically and use the normal host default when no catalog is available. Pod choices use a managed worktree. Workspace creation hooks retain final authority over a choice.

## Consequences

The catalog carries no credentials. Providers can expire choices during loss of connectivity. Existing conversations keep their workspace, and regular playbook launches still use their own configuration.
