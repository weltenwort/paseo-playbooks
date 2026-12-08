# Project Playbooks Manager naming

Status: Accepted

## Context

The coordinator was renamed to Project Playbooks Manager across the plugin, panel, tools, configuration and documentation. Its implementation and stored project registry need a single name so the feature is discoverable and maintainable.

## Decision

Use Project Playbooks Manager as the feature name. Code identifiers use `ProjectPlaybooksManager` or `projectManager`; plugin labels use `playbooks/project_manager`; configuration lives in `project_manager/project_manager.yaml` and uses `project_playbooks_manager:`. The `project_manager:` YAML key remains an accepted alias. Registry files use `project_manager.json` and `project_manager-archive.json`. RPCs and agent tools use the `project_manager.*` and `get_project_manager` names. Existing design records are renamed with the feature terminology while their decisions remain unchanged.

## Consequences

Projects should place configuration and instructions in the renamed folder and use the canonical YAML key. Agent labels, RPC names, registry filenames, translation keys and documentation use the new names. The project registry starts under its renamed filename.
