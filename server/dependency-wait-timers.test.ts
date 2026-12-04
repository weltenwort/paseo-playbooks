import { chmod, cp, mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadPlaybooks } from "./loader";
import { admittedRunIds, limitVerdict } from "./rate-limit";
import { newRun } from "./engine";
import { Runtime } from "./runtime";
import { RunStore } from "./store";
import { elapsedMs, slowSteps, slowView } from "../shared/slow";
import { runningFor } from "../shared/elapsed";
import { accrueWaits, attemptWaitedMs, runWaitedMs, stepWaitedMs } from "../shared/wait";
import { runDependencyWait, summarizeRun } from "../shared/types";

// ADR 2026-12-01-dependency-wait-timers.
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
    timeout: 2s
    script: { run: wait.sh, poll: 1s, wait: { kind: dependency } }
  - id: ship
    needs: [wait_deps]
    script: { run: ship.sh }
`;

const WAIT_SH = `#!/bin/sh
if [ -f "$PWD/done" ]; then echo '{"summary": "free"}'; exit 0; fi
echo "blocked_on: pr:67"
exit 75
`;

describe("dependency wait: slots and timers", () => {
  it("does not count waiting time in the step's timeout, its elapsed time or the run's, and the run takes no place in the playbook cap", async () => {
    const { loaded, store, runtime, dir } = await setup(PLAYBOOK, { "wait.sh": WAIT_SH, "ship.sh": "#!/bin/sh\n" });
    const run = await runtime.startPlaybook({ id: "m", workspaceId: "ws", cwd: "/" }, "wait", {}, { playbook: loaded.playbook! });
    await until(() => store.get(run.id)!.steps.wait_deps!.attempts[0]?.dependencyWait != null);
    const waiting = store.get(run.id)!;
    expect(waiting.waitingSince).not.toBeNull();
    // The playbook cap: a waiting run takes no place; a run that is not waiting does.
    const other = newRun({ id: "other", playbook: loaded.playbook!, workspaceId: "ws2", workspaceDir: dir, projectId: waiting.projectId, branch: null, managerAgentId: "m2", inputs: {}, now: new Date(Date.parse(waiting.createdAt) + 1000).toISOString() });
    expect([...admittedRunIds([waiting, other], 1)!]).toEqual(["other"]);
    const resumed = structuredClone(waiting);
    resumed.steps.wait_deps!.attempts[0]!.dependencyWait = null;
    expect([...admittedRunIds([resumed, other], 1)!]).toEqual([run.id]);
    expect(limitVerdict(waiting, [waiting, other], { steps: null, playbooks: 1 }, 0)).toBeNull();
    // Past the step's 2 s timeout: still waiting, not failed.
    await new Promise((resolve) => setTimeout(resolve, 3500));
    expect(store.get(run.id)!.steps.wait_deps!.status).toBe("running");
    expect(store.get(run.id)!.steps.wait_deps!.attempts[0]!.dependencyWait).not.toBeNull();
    // The wait ends: the step completes (no timeout), and the time waited is kept apart.
    await writeFile(path.join(dir, "done"), "");
    await until(() => store.get(run.id)!.steps.wait_deps!.status === "completed");
    await until(() => store.get(run.id)!.status === "completed");
    const done = store.get(run.id)!;
    const attempt = done.steps.wait_deps!.attempts[0]!;
    expect(attempt.dependencyWait).toBeNull();
    expect(attempt.waitedMs).toBeGreaterThan(3000);
    expect(done.waitingSince).toBeNull();
    expect(done.waitedMs).toBeGreaterThan(3000);
    const view = slowView(done).steps.wait_deps!;
    const total = Date.parse(attempt.endedAt!) - Date.parse(attempt.startedAt);
    expect(elapsedMs(view, 0)).toBe(Math.max(0, total - attempt.waitedMs));
    expect(elapsedMs(view, 0)!).toBeLessThan(total - 3000);
    expect(summarizeRun(done).steps.wait_deps!.waitedMs).toBe(attempt.waitedMs);
  }, 20_000);

  it("measures waits: open and closed, per attempt, step and run; stale waits close; UI elapsed leaves them out", () => {
    const attempt = { dependencyWait: { since: "2026-12-01T10:00:00Z", checkedAt: "2026-12-01T10:00:00Z", blockers: [] }, endedAt: null, waitedMs: 60_000 };
    const now = Date.parse("2026-12-01T10:10:00Z");
    expect(attemptWaitedMs(attempt, now)).toBe(60_000 + 600_000);
    expect(attemptWaitedMs(attempt)).toBe(60_000);
    expect(attemptWaitedMs({ ...attempt, endedAt: "2026-12-01T10:05:00Z" }, now)).toBe(60_000 + 300_000);
    expect(stepWaitedMs({ attempts: [attempt, { dependencyWait: null, endedAt: null, waitedMs: 5 }] }, now)).toBe(660_005);
    expect(runWaitedMs({ waitedMs: 1000, waitingSince: "2026-12-01T10:09:00Z" }, now)).toBe(61_000);
    expect(runWaitedMs({ waitedMs: 1000, waitingSince: null }, now)).toBe(1000);
    expect(runningFor("2026-12-01T09:00:00Z", now, 0)).toBe("1h10m");
    expect(runningFor("2026-12-01T09:00:00Z", now, 3_600_000)).toBe("10m");
    expect(elapsedMs({ status: "completed", startedAt: "2026-12-01T09:00:00Z", endedAt: "2026-12-01T10:00:00Z", waitedMs: 3_000_000 }, 0)).toBe(600_000);
  });

  it("closes the wait of an attempt that ended without clearing it, and the run's own wait", async () => {
    const { loaded, store, runtime } = await setup(PLAYBOOK.replace("timeout: 2s", "timeout: 1h"), { "wait.sh": WAIT_SH, "ship.sh": "#!/bin/sh\n" });
    const run = await runtime.startPlaybook({ id: "m", workspaceId: "ws", cwd: "/" }, "wait", {}, { playbook: loaded.playbook! });
    await until(() => store.get(run.id)!.waitingSince !== null);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await runtime.cancelRun(run.id, "test", null);
    const canceled = store.get(run.id)!;
    expect(runDependencyWait(canceled)).toBeNull();
    expect(canceled.waitingSince).toBeNull();
    expect(canceled.waitedMs).toBeGreaterThan(100);
    const attempt = canceled.steps.wait_deps!.attempts[0]!;
    expect(attempt.dependencyWait).toBeNull();
    expect(attempt.waitedMs).toBeGreaterThan(100);
    // A second pass changes nothing.
    const copy = structuredClone(canceled);
    accrueWaits(copy, new Date().toISOString());
    expect(copy).toEqual(canceled);
  }, 20_000);
});
