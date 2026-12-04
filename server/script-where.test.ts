import { chmod, cp, mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadPlaybooks } from "./loader";
import { Runtime } from "./runtime";
import { RunStore } from "./store";
import { WORKSPACE_FALLBACK_NOTE, workspaceScriptFile } from "./workspace-exec";

const EXAMPLES = path.resolve(__dirname, "..", "examples");
const temps: string[] = [];
const runtimes: Runtime[] = [];
afterEach(async () => {
  await Promise.all(runtimes.splice(0).map((runtime) => runtime.dispose()));
  await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function setup(playbook: string) {
  const dir = await mkdtemp(path.join(tmpdir(), "script-where-"));
  temps.push(dir);
  const root = path.join(dir, ".paseo/plugins/playbooks");
  await mkdir(path.join(root, "scripts"), { recursive: true });
  await cp(path.join(EXAMPLES, ".paseo/plugins/playbooks/roles"), path.join(root, "roles"), { recursive: true });
  await writeFile(path.join(root, "wait.yaml"), playbook);
  await writeFile(path.join(root, "scripts", "ok.sh"), "#!/bin/sh\necho hello\nexit 75\n");
  await chmod(path.join(root, "scripts", "ok.sh"), 0o755);
  const loaded = (await loadPlaybooks(dir)).entries.find((entry) => entry.id === "wait")!;
  return { dir, loaded };
}

async function runOnce(playbook: string) {
  const { dir, loaded } = await setup(playbook);
  const store = new RunStore(path.join(dir, "runs"));
  await store.init();
  const workspace = { id: "ws", projectId: "p", workspaceDirectory: dir };
  const ref = (agentId: string) => ({ refresh: async () => ({ agent: { id: agentId, status: "idle", provider: "claude", model: null, archivedAt: null } }), send: async () => undefined, reload: async () => undefined });
  const runtime = new Runtime(store, { autoStartAgents: false });
  runtimes.push(runtime);
  await runtime.attach({ agents: { ref }, workspaces: { ref: () => ({ refresh: async () => workspace }) } } as never);
  const run = await runtime.startPlaybook({ id: "m", workspaceId: "ws", cwd: "/" }, "wait", {}, { playbook: loaded.playbook! });
  const end = Date.now() + 5000;
  while (runtime.scriptOutput(run.id, "check").checks.length === 0 && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 20));
  return { store, run, runtime };
}

const PB = (script: string) => `title: Wait\nsteps:\n  - id: check\n    script: ${script}\n    timeout: 1m\n`;

describe("script.where: loading", () => {
  it("defaults to the daemon (unset) and accepts daemon and workspace", async () => {
    const defaulted = await setup(PB("{ run: ok.sh, poll: 1m }"));
    expect(defaulted.loaded.errors).toEqual([]);
    expect(defaulted.loaded.playbook!.steps[0]!.where).toBeUndefined();
    for (const where of ["daemon", "workspace"]) {
      const { loaded } = await setup(PB(`{ run: ok.sh, poll: 1m, where: ${where} }`));
      expect(loaded.errors).toEqual([]);
      expect(loaded.playbook!.steps[0]!.where).toBe(where);
    }
  });

  it("refuses an unknown value, an unknown key beside it and a flat `where`", async () => {
    expect((await setup(PB("{ run: ok.sh, where: pod }"))).loaded.errors.join("\n")).toMatch(/steps.0.script.where/);
    expect((await setup(PB("{ run: ok.sh, wher: workspace }"))).loaded.errors.join("\n")).toMatch(/Unrecognized key: "wher"/);
    const flat = (await setup(`title: Wait\nsteps:\n  - id: check\n    script: { run: ok.sh }\n    where: workspace\n`)).loaded.errors.join("\n");
    expect(flat).toContain('step "check": `where` only applies in a script block');
    const role = (await setup(`title: Wait\nsteps:\n  - id: check\n    role: { name: implementer, where: workspace }\n`)).loaded.errors.join("\n");
    expect(role).toMatch(/steps.0.role: Unrecognized key: "where"/);
  });
});

describe("workspaceScriptFile: where: workspace never uses the daemon's copies", () => {
  const has = (...files: string[]) => (file: string) => files.includes(file);
  it("prefers the worktree, then the workspace", () => {
    expect(workspaceScriptFile("p/scripts/a.sh", { worktree: "/wt", workspace: "/ws" }, has("/wt/p/scripts/a.sh", "/ws/p/scripts/a.sh"))).toEqual({ file: "/wt/p/scripts/a.sh" });
    expect(workspaceScriptFile("p/scripts/a.sh", { worktree: "/wt", workspace: "/ws" }, has("/ws/p/scripts/a.sh"))).toEqual({ file: "/ws/p/scripts/a.sh" });
  });
  it("refuses an absolute path and a script found nowhere there (the refreshed copy is not looked at)", () => {
    expect(workspaceScriptFile("/daemon/a.sh", { worktree: null, workspace: "/ws" }, () => true)).toMatchObject({ error: expect.stringContaining("not an absolute path") });
    expect(workspaceScriptFile("p/a.sh", { worktree: null, workspace: "/ws" }, has("/data/run-scripts/r/p/a.sh"))).toMatchObject({ error: expect.stringContaining("never uses the daemon's refreshed copy") });
  });
});

describe("script.where: runtime", () => {
  it("where: workspace runs on the daemon today and says so once, in the check's output", async () => {
    const { runtime, run } = await runOnce(PB("{ run: ok.sh, poll: 1m, where: workspace }"));
    const out = runtime.scriptOutput(run.id, "check");
    expect(out.checks[0]!.tail).toContain(WORKSPACE_FALLBACK_NOTE);
    expect(out.checks[0]!.tail).toContain("hello");
    expect(out.checks[0]!.outcome).toBe("not_yet");
  });

  it("the default stays as before: no note", async () => {
    const { runtime, run } = await runOnce(PB("{ run: ok.sh, poll: 1m }"));
    expect(runtime.scriptOutput(run.id, "check").checks[0]!.tail).not.toContain("where: workspace");
  });
});
