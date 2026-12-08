# Images and tables in the Project Playbooks Manager and in gate bodies

Status: Accepted

Answers issue #376. Complements `2026-11-11-project_manager-attachments.md` (the human sending files to the Project Playbooks Manager).

## Context

The Project Playbooks Manager, and the people deciding a gate, need to see a screenshot or a table, not read about it. The text
comes from sub-agents, so it is untrusted. What a plugin client can draw: React Native views (including `Image`),
the host's `Markdown` (its handling of images and HTML is host-owned and not documented), and `DocumentFrame`,
an isolated frame that takes only a local URL from a `PluginFile` — which a plugin receives only in a file panel,
not in the Project Playbooks Manager column or a gate card. There is no sandboxed surface for HTML, mermaid or charts there.

## Decision

- Text goes through `shared/rich.ts` before it is drawn. Images on a line of their own and pipe tables become
  blocks drawn by `client/rich.tsx`; the rest goes to the host `Markdown`, defanged first: inline and
  reference-style images become text, raw HTML is escaped, links other than http(s)/mailto/relative lose their
  destination, fenced code is left alone.
- Used for the Project Playbooks Manager's replies and for a gate's summary and details (the gate body already is Markdown text).
  The Project Playbooks Manager learns the syntax from its system prompt, and `request_gate`'s `details` says it.
- Image sources, raster only (PNG, JPEG, GIF, WebP; never SVG), at most 5 MB, at most 8 images per text:
  - `data:image/…;base64,` drawn as is when within the size cap;
  - `https:` (no credentials in the URL): not fetched until the human presses a button, since a URL can carry
    data out; `http:`, `file:`, `javascript:` and every other scheme are refused;
  - an absolute path on the host, read by the new RPC `rich.read-image` and returned as a data URL: the path is
    resolved through symlinks and must lie under the temp folder, `~/.paseo/worktrees` or a workspace the daemon
    lists, be a regular file with an image extension and image magic bytes, and fit the cap. Refusals say nothing
    about what exists elsewhere.
- Tables: at most 200 rows, 12 columns, 500 characters per cell, cells sanitized like inline text.
- Not built: sandboxed HTML cards, mermaid, chart JSON. They need a sandboxed frame the SDK does not expose to
  these surfaces; no workaround that renders agent HTML in the app is acceptable.

## Consequences

- A hostile body can at worst show text, a note or an image the human may already read on the host; it cannot run
  script, load a remote resource unasked or read files outside the roots.
- The host `Markdown` may still render what the sanitizer lets through (links, emphasis, code) as it does today.
- Follow-up: HTML/mermaid/chart rendering once Paseo lets a plugin open a `DocumentFrame` on content it provides
  (for example a plugin-served URL or a `PluginFile` handle outside a file panel), and `file:` images if wanted.
