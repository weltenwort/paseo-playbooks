import { chmod, mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Every fs call of the loaders gets a latency (a network drive) and is counted. Mocking node:fs/promises, not the plugin's own
// layer, so this file measures any revision of the loaders (see docs/adrs/2026-12-02-display-cache.md).
const LATENCY_MS = 5;
const counter = vi.hoisted(() => ({ ops: 0, delayMs: 0 }));
vi.mock("node:fs/promises", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs/promises")>();
  const slow = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => async (...args: A): Promise<R> => {
    if (counter.delayMs > 0) {
      counter.ops++;
      await new Promise((resolve) => setTimeout(resolve, counter.delayMs));
    }
    return fn(...args);
  };
  return { ...real, readFile: slow(real.readFile as never), readdir: slow(real.readdir as never), stat: slow(real.stat as never), access: slow(real.access as never) };
});

import { invalidateDisplayCache } from "./display-cache";
import { loadPlaybooks, loadPlaybooksForDisplay, loadProjectPlaybooksManager, loadProjectPlaybooksManagerForDisplay } from "./loader";

const PLAYBOOKS = ".paseo/plugins/playbooks";
let dir = "";

/** A monorepo-like tree: 100 playbooks, 40 roles, 60 script steps, spread over the default folder and 3 profiles. */
async function fixture(root: string): Promise<void> {
  const repos = [
    { rel: PLAYBOOKS, playbooks: 40, roles: 16, scripts: 24 },
    ...["alpha", "beta", "gamma"].map((name) => ({ rel: `${PLAYBOOKS}/profiles/${name}`, playbooks: 20, roles: 8, scripts: 12 })),
  ];
  for (const repo of repos) {
    const base = path.join(root, repo.rel);
    await mkdir(path.join(base, "scripts"), { recursive: true });
    await mkdir(path.join(base, "defaults"), { recursive: true });
    await writeFile(path.join(base, "defaults", "main.yaml"), "role: { silence: 30m }\n");
    for (let r = 0; r < repo.roles; r++) {
      await mkdir(path.join(base, "roles", `role${r}`), { recursive: true });
      await writeFile(path.join(base, "roles", `role${r}`, "role.yaml"), `title: Role ${r}\n`);
      await writeFile(path.join(base, "roles", `role${r}`, "instructions.md"), `Do the work of role ${r}.\n`);
    }
    for (let s = 0; s < repo.scripts; s++) {
      await writeFile(path.join(base, "scripts", `check${s}.sh`), "#!/bin/sh\nexit 0\n");
      await chmod(path.join(base, "scripts", `check${s}.sh`), 0o755);
    }
    for (let p = 0; p < repo.playbooks; p++) {
      const scripts = [0, 1].map((k) => (p * 2 + k) % repo.scripts).filter((_, k) => p * 2 + k < repo.scripts);
      const steps = [`  - id: work\n    role: { name: role${p % repo.roles} }\n    outputs: { result: { description: result } }`, ...scripts.map((s, k) => `  - id: check${k}\n    script: { run: check${s}.sh }`)];
      await writeFile(path.join(base, `play${p}.yaml`), `title: Playbook ${p}\nsteps:\n${steps.join("\n")}\n`);
    }
  }
  await mkdir(path.join(root, PLAYBOOKS, "project_manager"), { recursive: true });
  await writeFile(path.join(root, PLAYBOOKS, "project_manager", "project_manager.yaml"), "project_manager:\n  watch: [run.failed]\n");
  await writeFile(path.join(root, PLAYBOOKS, "project_manager", "instructions.md"), "Be useful.\n");
}

async function measure<T>(fn: () => Promise<T>): Promise<{ ops: number; ms: number; value: T }> {
  counter.ops = 0;
  counter.delayMs = LATENCY_MS;
  const started = performance.now();
  try {
    const value = await fn();
    return { ops: counter.ops, ms: Math.round(performance.now() - started), value };
  } finally {
    counter.delayMs = 0;
  }
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "nfs-bench-"));
  await fixture(dir);
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe(`fs cost with ${LATENCY_MS} ms per call`, () => {
  const options = { projectId: "p", activeProfiles: ["alpha", "beta", "gamma"] };

  it("a playbook-list refresh and a ProjectPlaybooksManager open", { timeout: 120_000 }, async () => {
    const list = await measure(() => loadPlaybooks(dir, options));
    const project_manager = await measure(() => loadProjectPlaybooksManager(dir, options));
    console.log(`[bench] playbook list (cold load): ${list.ops} fs calls, ${list.ms} ms`);
    console.log(`[bench] ProjectPlaybooksManager open (cold load): ${project_manager.ops} fs calls, ${project_manager.ms} ms`);
    expect(list.value.entries.length).toBe(100);
    expect(list.value.entries.filter((entry) => entry.errors.length > 0)).toEqual([]);
    expect(project_manager.value.configured).toBe(true);
  });

  it("the refresh after the first one reads nothing", { timeout: 120_000 }, async () => {
    invalidateDisplayCache();
    const first = await measure(() => loadPlaybooksForDisplay(dir, options));
    const again = await measure(() => loadPlaybooksForDisplay(dir, options));
    const projectManagerFirst = await measure(() => loadProjectPlaybooksManagerForDisplay(dir, options));
    const projectManagerAgain = await measure(() => loadProjectPlaybooksManagerForDisplay(dir, options));
    console.log(`[bench] playbook list: first ${first.ops} calls / ${first.ms} ms, next ${again.ops} calls / ${again.ms} ms`);
    console.log(`[bench] ProjectPlaybooksManager listing: first ${projectManagerFirst.ops} calls / ${projectManagerFirst.ms} ms, next ${projectManagerAgain.ops} calls / ${projectManagerAgain.ms} ms`);
    expect(again.ops).toBe(0);
    expect(projectManagerAgain.ops).toBe(0);
  });
});
