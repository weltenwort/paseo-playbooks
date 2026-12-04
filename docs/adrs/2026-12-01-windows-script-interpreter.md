# Script steps start through an interpreter on Windows

## Status

Accepted

## Context

The plugin started a script step with `spawn(file, [], …)` and no shell. On Windows that can only
start `.exe` files: any other script failed with `spawn EFTYPE` before it ran (issue #361).

## Decision

- `server/script-launch.ts` holds a pure function, `scriptLaunch(file, { platform, interpreter, env, exists })`,
  that returns the program and arguments to spawn. The runtime calls it for script steps and for
  a stage's admission script, and keeps cwd, env, stdio and exit code as they were.
- Any platform but Windows: the file itself, exactly as before. `interpreter` is ignored there.
- Windows: `script.interpreter` (a program that takes the script's path) when set; else by
  extension: `.exe`/`.com` directly, `.ps1` through PowerShell, `.cmd`/`.bat` through `cmd.exe`,
  anything else (`.sh`, no extension) through the bash of Git for Windows (looked up under
  `ProgramFiles`, `ProgramFiles(x86)` and `LOCALAPPDATA\Programs`, else `bash` on the PATH). Git's
  bash is preferred because a bare `bash` may be the WSL launcher.
- `interpreter` is a new option of the `script:` block, as the format rule asks (block first). The
  admission script of a queue has none: it uses the extension rule.

## Consequences

- `.sh` scripts work on Windows with Git for Windows installed, with no `.exe` launcher.
- The logic is unit-tested on every platform, since it takes the platform as input.
- `interpreter` is a single program, not a command line with arguments; a script that needs
  flags can carry them in its own shebang or a wrapper.
