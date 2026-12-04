/**
 * The plugin reads the daemon's data directory (`$PASEO_HOME/plugin-data/...`), including the global playbook library
 * (ADR 2026-11-28-daemon-global-playbooks). Point every test file at an empty home, so a developer's real library or
 * config never changes a result. A test that needs its own home still stubs `PASEO_HOME` itself.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

const home = mkdtempSync(path.join(tmpdir(), "playbooks-test-home-"));
process.env.PASEO_HOME = home;
afterAll(() => rmSync(home, { recursive: true, force: true }));
