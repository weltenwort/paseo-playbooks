import { chmod, cp, mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadPlaybooks } from "./loader";
import { runningStepCount } from "./rate-limit";
import { dependencyBlockers, Runtime } from "./runtime";
import { RunStore } from "./store";
import { slowSteps, slowView } from "../shared/slow";
import { indexBadges, stateBadge } from "../shared/workspace-badges";
import { blockersText, runDependencyWait, summarizeRun } from "../shared/types";
import { runTone } from "../client/run-tabs";

// ADR 2026-12-01-dependency-wait.
const EXAMPLES = path.resolve(__dirname, "..", "examples");
const temps: string[] = [];
const runtimes: Runtime[] = [];
afterEach(async () => {
  await Promise.all(runtimes.splice(0).map((runtime) => runtime.dispose()));
  await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function fakePaseo() {
  const ref = (agentId: string) => ({
    refresh: async () => ({ agent: { id: agentId, status: "idle", provider: "claude", model: null, archivedAt: null } }),
    send: async () => undefined,
    reload: async () => undefined,
  });
  const workspace = { id: "ws", projectId: "p", workspaceDirectory: null as string | null };
  return { paseo: { agents: { ref }, workspaces: { ref: (id: string) => ({ refresh: async () => ({ ...workspace, id }) }) } }, workspace };
}

async function setup(playbook: string, scripts: Record<string, string>) {
  const dir = await mkdtemp(path.join(tmpdir(), "depwait-"));
  temps.push(dir);
  const root = path.join(dir, ".paseo/plugins/playbooks");
  await mkdir(path.join(root, "scripts"), { recursive: true });
  await cp(path.join(EXAMPLES, ".paseo/plugins/playbooks/roles"), path.join(root, "roles"), { recursive: true });
  await writeFile(path.join(root, "wait.yaml"), playbook);
  for (const [name, body] of Object.entries(scripts)) {
    await writeFile(path.join(root, "scripts", name), body);
    await chmod(path.join(root, "scripts", name), 0o755);
  }
  const loaded = (await loadPlaybooks(dir)).entries.find((entry) => entry.id === "wait")!;
  const store = new RunStore(path.join(dir, "runs"));
  await store.init();
  const fake = fakePaseo();
  fake.workspace.workspaceDirectory = dir;
  const runtime = new Runtime(store, { autoStartAgents: false });
  runtimes.push(runtime);
  await runtime.attach(fake.paseo as never);
  return { dir, loaded, store, runtime };
}

async function until(check: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

const PLAYBOOK = `
title: Wait
steps:
  - id: wait_deps
    script: { run: wait.sh, poll: 1h, wait: { kind: dependency } }
  - id: ship
    needs: [wait_deps]
    script: { run: ship.sh }
`;

// "Not yet" until $DONE_FILE exists, naming two blockers on the way.
const WAIT_SH = `#!/bin/sh
if [ -f "$PWD/done" ]; then echo '{"summary": "free"}'; exit 0; fi
echo 'checking'
echo "blocked_on: pr:67"
echo "blocked_on: run:run_other"
exit 75
`;

describe("dependency wait", () => {
  it("loads script.wait and refuses a wait without poll or with another kind", async () => {
    const { loaded, dir } = await setup(PLAYBOOK, { "wait.sh": WAIT_SH, "ship.sh": "#!/bin/sh\n" });
    expect(loaded.errors).toEqual([]);
    expect(loaded.playbook!.steps.find((step) => step.id === "wait_deps")).toMatchObject({ dependencyWait: true, pollMs: 3_600_000 });
    expect(loaded.playbook!.steps.find((step) => step.id === "ship")!.dependencyWait).toBeUndefined();
    const root = path.join(dir, ".paseo/plugins/playbooks");
    await writeFile(path.join(root, "nopoll.yaml"), "title: T\nsteps:\n  - id: a\n    script: { run: wait.sh, wait: { kind: dependency } }\n");
    await writeFile(path.join(root, "kind.yaml"), "title: T\nsteps:\n  - id: b\n    script: { run: wait.sh, poll: 1m, wait: { kind: nothing } }\n");
    await writeFile(path.join(root, "role.yaml"), "title: T\nsteps:\n  - id: c\n    role: { name: implementer, wait: { kind: dependency } }\n");
    const entries = (await loadPlaybooks(dir)).entries;
    const errorsOf = (id: string) => entries.find((entry) => entry.id === id)!.errors.join("\n");
    expect(errorsOf("nopoll")).toContain('step "a": script.wait needs `poll`');
    expect(errorsOf("kind")).toMatch(/script\.wait\.kind/);
    expect(errorsOf("role")).toMatch(/role: Unrecognized key: "wait"/);
  });

  it("reads the blocker marker lines of a check", () => {
    const out = ["chatter", "blocked_on: pr:67", "blocked_on: run:run_6b4d20", "blocked_on:   pr:acme/app#9  ", "blocked_on: pr:67", "blocked_on: tag:x", "blocked_on: pr:", " blocked_on: pr:1", "blocked_on: pr:a b", ""].join("\n");
    expect(dependencyBlockers(out)).toEqual([
      { kind: "pr", ref: "67" },
      { kind: "run", ref: "run_6b4d20" },
      { kind: "pr", ref: "acme/app#9" },
    ]);
    expect(dependencyBlockers("no marker\n")).toEqual([]);
  });

  it("is waiting (not running) while the script says not yet, apart from rate limiting, and ends with the wait", async () => {
    const { loaded, store, runtime, dir } = await setup(PLAYBOOK, { "wait.sh": WAIT_SH, "ship.sh": "#!/bin/sh\n" });
    const run = await runtime.startPlaybook({ id: "m", workspaceId: "ws", cwd: "/" }, "wait", {}, { playbook: loaded.playbook! });
    await until(() => store.get(run.id)!.steps.wait_deps!.attempts[0]?.dependencyWait != null);
    const current = store.get(run.id)!;
    expect(current.steps.wait_deps!.status).toBe("running");
    expect(current.steps.wait_deps!.attempts[0]!.dependencyWait!.blockers).toEqual([
      { kind: "pr", ref: "67" },
      { kind: "run", ref: "run_other" },
    ]);
    const wait = runDependencyWait(current)!;
    expect(blockersText(wait)).toBe("PR #67, run run_other");
    expect(current.rateHold).toBeNull();
    // Counted as not running; not slow whatever its age; sidebar and tabs say so.
    expect(runningStepCount([current])).toBe(0);
    const summary = summarizeRun(current);
    expect(summary.dependencyWait).toEqual(wait);
    expect(summary.steps.wait_deps!.dependencyWait).toBe(true);
    expect(stateBadge(summary)).toMatchObject({ kind: "dependency", tone: "teal", detail: "PR #67, run run_other" });
    expect(stateBadge(current)).toMatchObject({ kind: "dependency" });
    expect(indexBadges([summary], Date.now()).get("ws")).toMatchObject({ rowTone: "dependency", run: { state: "dependency" } });
    expect(runTone(current, false)).toBe("dependency");
    const view = slowView(current);
    view.steps.wait_deps!.startedAt = new Date(Date.now() - 3 * 3_600_000).toISOString();
    const history = [1, 2, 3].map((n) => ({ id: `old${n}`, playbook: view.playbook, steps: { wait_deps: { status: "completed", startedAt: "2026-01-01T00:00:00Z", endedAt: "2026-01-01T00:01:00Z" } } }));
    expect(Object.keys(slowSteps(view, history, Date.now()))).toEqual([]);
    expect(Object.keys(slowSteps({ ...view, steps: { wait_deps: { ...view.steps.wait_deps!, dependencyWait: false } } }, history, Date.now()))).toEqual(["wait_deps"]);
    // Paused by a human: paused, not waiting.
    await store.mutate(run.id, (draft) => void (draft.pausedAt = new Date().toISOString()));
    expect(runDependencyWait(store.get(run.id)!)).toBeNull();
    expect(stateBadge(store.get(run.id)!)).toMatchObject({ kind: "paused" });
    await store.mutate(run.id, (draft) => void (draft.pausedAt = null));
    // The wait ends when the script succeeds (here: by the blocker run ending, no waiting for the hour's poll).
    await writeFile(path.join(dir, "done"), "");
    await runtime.cancelRun(run.id, "test", null);
  });

  it("checks again at once when a blocker run ends", async () => {
    const { loaded, store, runtime, dir } = await setup(PLAYBOOK, { "wait.sh": WAIT_SH, "ship.sh": "#!/bin/sh\n" });
    const blocker = await runtime.startPlaybook({ id: "m", workspaceId: "ws", cwd: "/" }, "wait", {}, { playbook: loaded.playbook! });
    const waiting = await runtime.startPlaybook({ id: "m2", workspaceId: "ws2", cwd: "/" }, "wait", {}, { playbook: loaded.playbook! });
    await until(() => store.get(waiting.id)!.steps.wait_deps!.attempts[0]?.dependencyWait != null);
    // Point the waiting run at the blocker run, then end that run: the check runs now, not in an hour.
    await store.mutate(waiting.id, (draft) => void (draft.steps.wait_deps!.attempts[0]!.dependencyWait!.blockers = [{ kind: "run", ref: blocker.id }]));
    await writeFile(path.join(dir, "done"), "");
    await runtime.cancelRun(blocker.id, "test", null);
    await until(() => store.get(waiting.id)!.steps.wait_deps!.status === "completed");
    expect(store.get(waiting.id)!.steps.wait_deps!.attempts[0]!.dependencyWait).toBeNull();
  });

  it("is plain running work before the first check names a blocker, and again when a check names none", async () => {
    const script = `#!/bin/sh\n[ -f "$PWD/done" ] && exit 0\n[ -f "$PWD/blocked" ] && echo "blocked_on: pr:5"\nexit 75\n`;
    const { loaded, store, runtime, dir } = await setup(PLAYBOOK.replace("poll: 1h", "poll: 1s"), { "wait.sh": script, "ship.sh": "#!/bin/sh\n" });
    const run = await runtime.startPlaybook({ id: "m", workspaceId: "ws", cwd: "/" }, "wait", {}, { playbook: loaded.playbook! });
    await until(() => (store.get(run.id)!.steps.wait_deps!.attempts[0]?.checks ?? 0) >= 1);
    expect(store.get(run.id)!.steps.wait_deps!.attempts[0]!.dependencyWait).toBeNull();
    expect(runDependencyWait(store.get(run.id)!)).toBeNull();
    await writeFile(path.join(dir, "blocked"), "");
    await until(() => store.get(run.id)!.steps.wait_deps!.attempts[0]!.dependencyWait != null);
    expect(runDependencyWait(store.get(run.id)!)!.blockers).toEqual([{ kind: "pr", ref: "5" }]);
    await rm(path.join(dir, "blocked"));
    await until(() => store.get(run.id)!.steps.wait_deps!.attempts[0]!.dependencyWait === null);
    expect(runDependencyWait(store.get(run.id)!)).toBeNull();
    await writeFile(path.join(dir, "done"), "");
    await until(() => store.get(run.id)!.steps.wait_deps!.status === "completed");
  });
});
