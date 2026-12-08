# Look up a project's Project Playbooks Manager by host

## Status

Accepted

## Context

A project can have a Project Playbooks Manager on each daemon. An agent needs the destination host and the full Project Playbooks Manager agent ID to address the correct session.

## Decision

Expose the read-only `get_project_manager` tool in chats that receive the common Playbooks tools. It takes the project ID on the destination daemon and an optional server ID from `list_hosts`. Omitting the server ID selects the current daemon. Use Paseo's registered host routing and find the existing agent by its exact Project Playbooks Manager and project labels, including background workspaces.

## Consequences

The response gives the host, project, full agent ID and current agent status. An empty lookup returns `not_found` with a null agent ID. A failed host connection or multiple matches returns an error. The tool leaves agent and workspace state untouched.
