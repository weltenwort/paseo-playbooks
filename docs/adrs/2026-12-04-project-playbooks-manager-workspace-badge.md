# Project Playbooks Manager workspace badge

## Status

Accepted

## Context

Project Playbooks Manager workspaces appear alongside ordinary workspaces in the Paseo sidebar.

## Decision

Show a muted PPM badge on a workspace row when the host’s agent cache contains a manager in that workspace. Use the existing manager agent label so previously created managers qualify too.

## Consequences

The badge identifies the manager’s workspace. Paseo continues to show activity separately, and the badge uses cached state without a new daemon request.
