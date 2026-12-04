# Background fan-out workspaces

## Status

Accepted

## Context

A fan-out creates a workspace for every item and every pool refill. A nested fan-out can add many workspace entries to the Paseo sidebar.

## Decision

Add an optional boolean `fanout.background`. When true, the fan-out creates background workspaces for items and refill runs. Fan-outs started in a background run workspace also create background workspaces, including those inside inline playbooks. The setting is inherited even when a descendant declares `background: false`.

## Consequences

The parent keeps its current visibility. Inline playbooks share the run workspace. Detached hand-offs and independently started runs follow their own workspace rules.
