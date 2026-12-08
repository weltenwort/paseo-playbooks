# Project Playbooks Manager dropdown

## Status

Accepted

## Context

The Playbooks screen embedded a Project Playbooks Manager chat column and required project configuration before creating a conversation. Paseo has a native conversation view and a daemon project registry that includes projects without workspaces.

## Decision

Replace the Project Playbooks Manager column with a Project Playbooks Manager dropdown. List existing conversations first, show their agent status, and sort both groups alphabetically. Selecting a project opens the native conversation and creates it in a foreground workspace if necessary. Use built-in manager settings when the project has no `project_manager/` configuration.

## Consequences

Existing conversations remain addressable through their saved agent IDs. Keep the `project_manager/` configuration paths, registry and tool identifiers for compatibility. This supersedes the chat column, its display and copy controls, and the foreground and setup rules for conversations opened from the Playbooks screen.
