# workspace.title: a `pr` filter for PR URLs

## Status

Accepted. Extends `docs/adrs/2026-11-23-workspace-title-template.md`.

## Context

A PR-shipping playbook takes its PR URLs as an input. `Ship {pr_urls}` pasted the raw, possibly
multi-line URLs into the title (`Ship https://github.com/anyshift-io/annie-brain/pull/220`), where
`Ship anyshift-io/annie-brain#220` was wanted.

## Decision

- A placeholder may carry a filter: `{input|pr}`. `pr` turns every GitHub pull request URL in the
  value into `owner/repo#n`, joined by `, `. Without a URL it joins the whitespace-separated words
  (so `owner/repo#n` lines work too).
- No new playbook field: the template string only gains this syntax. Unknown filters are not
  placeholders and stay literal. Emptiness and undeclared-input checks are unchanged.

## Consequences

- Only `pr` exists; more filters can follow the same `|name` form.
