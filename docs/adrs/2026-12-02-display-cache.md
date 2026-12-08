# Display reads of definitions are cached for a few seconds; execution reads are not

## Status

Accepted

## Context

Loading a project's playbooks or its Project Playbooks Manager reads many small files one after the other (every playbook, role, script, the
defaults, the user config, `project_manager.json`). On a network drive each call is a round trip, and the screens repeat the load: the
playbook list on every open and every 30 s, the Project Playbooks Manager listing every 15 s. Opening the Project Playbooks Manager view and the list was slow.

## Decision

- `loadPlaybooksForDisplay`, `loadProject Playbooks ManagerForDisplay` and `projectProfilesForDisplay` (server/loader.ts) keep a result for
  `DISPLAY_CACHE_TTL_MS` (15 s, server/display-cache.ts), per workspace directory and load options, and share one in-flight load
  between concurrent callers. They serve the screens only: the `listPlaybooks` and `listProjectProfiles` RPCs, the Project Playbooks Manager
  listing, the burn-rate tab.
- Whatever decides what runs reads fresh, never from this cache: a run start (the definition is frozen from a fresh read),
  `validate_playbooks`, `list_playbooks`, `refresh_scripts`, restart, stage admission, opening or restarting a Project Playbooks Manager, and the
  settings read when a turn ends.
- The cache is emptied (`invalidateDisplayCache`) on: a workspace created or archived, a profile / `default` / `@global` toggle
  (a write of the user config), a write of `project_manager.json`, `refresh_scripts`, and the plugin's own writes of playbook files
  (the starter and Project Playbooks Manager starter). A load that was running when it is emptied is not stored.
- Staleness: a playbook or Project Playbooks Manager file edited on disk outside the plugin shows within 15 s, and at once after any of the events above.
- The user config and `project_manager.json` stay parsed in memory; one `stat` (inode, size, mtime) tells whether the file changed, so
  the plugin's own writes and an outside edit are both seen on the next read.
- A load reads through a read scope (server/fsio.ts): the same path is read once per load (`project_manager.yaml` and `defaults/main.yaml`
  were read twice), and the files a repository will need (defaults, playbooks, roles, scripts) are read in parallel, at most 24 at a time.
- The Project Playbooks Manager tab polls every 30 s instead of 15 s.

## Consequences

- A refresh inside the TTL costs no file call; a cold list of 100 playbooks, 40 roles and 60 script steps with 5 ms per call went from 2392 ms to about 400 ms.
- The screens can show a definition up to 15 s old; they never decide anything from it.
- A new caller that reads a definition for display must use the `ForDisplay` loaders; anything that executes must keep `loadPlaybooks` / `loadProject Playbooks Manager`.
