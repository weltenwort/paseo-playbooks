# Project Playbooks Manager configuration key

## Status

Accepted

## Context

The foreground Project Playbooks Manager uses the existing Project Playbooks Manager coordinator and its repository configuration.

## Decision

Document `project_playbooks_manager:` as the root block in `project_manager/project_manager.yaml`. Accept the historical `project_manager:` key with the same schema and reject files that declare both. New foreground managers use the original coordinator prompt and prefer the existing default model. With no configured provider or model, they can use an available daemon provider when the default provider is unavailable.

## Consequences

Existing configuration, folder paths, instructions, and conversation identities continue to work. New starter files use the canonical spelling.
