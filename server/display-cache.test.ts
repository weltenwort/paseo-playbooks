import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DISPLAY_CACHE_TTL_MS, displayCached, invalidateDisplayCache } from "./display-cache";
import { loadPlaybooks, loadPlaybooksForDisplay, loadProjectPlaybooksManagerForDisplay } from "./loader";
import { setProjectProfile } from "./config";
import { ProjectPlaybooksManagerRegistry } from "./project_manager";

const PLAYBOOKS = ".paseo/plugins/playbooks";
const temps: string[] = [];

async function workspace(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "display-cache-"));
  temps.push(dir);
  await mkdir(path.join(dir, PLAYBOOKS), { recursive: true });
  return dir;
}
const write = (dir: string, rel: string, text: string) => writeFile(path.join(dir, PLAYBOOKS, rel), text);
const playbook = (title: string) => `title: ${title}\nsteps:\n  - id: a\n    gate: { question: ok }\n`;
const titleOf = (loaded: Awaited<ReturnType<typeof loadPlaybooks>>) => loaded.entries[0]?.title;

beforeEach(() => {
  invalidateDisplayCache();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(async () => {
  vi.useRealTimers();
  invalidateDisplayCache();
  await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("displayCached", () => {
  it("reuses a result for the TTL, then loads again", async () => {
    const load = vi.fn(async () => Date.now());
    const first = await displayCached("k", load);
    expect(await displayCached("k", load)).toBe(first);
    expect(load).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(DISPLAY_CACHE_TTL_MS + 1);
    expect(await displayCached("k", load)).not.toBe(first);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keys are independent", async () => {
    const load = vi.fn(async () => 1);
    await displayCached("a", load);
    await displayCached("b", load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("shares one load between concurrent callers", async () => {
    let release!: () => void;
    const load = vi.fn(() => new Promise<number>((resolve) => (release = () => resolve(7))));
    const calls = [displayCached("k", load), displayCached("k", load), displayCached("k", load)];
    release();
    expect(await Promise.all(calls)).toEqual([7, 7, 7]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("does not keep a failure", async () => {
    const load = vi.fn<() => Promise<number>>().mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(2);
    await expect(displayCached("k", load)).rejects.toThrow("boom");
    expect(await displayCached("k", load)).toBe(2);
  });

  it("an invalidation drops the result, and a load that was running does not store its old read", async () => {
    let release!: () => void;
    const slow = vi.fn(() => new Promise<string>((resolve) => (release = () => resolve("old"))));
    const running = displayCached("k", slow);
    invalidateDisplayCache();
    const fresh = vi.fn(async () => "new");
    expect(await displayCached("k", fresh)).toBe("new"); // does not join the load that started before
    release();
    expect(await running).toBe("old");
    expect(await displayCached("k", fresh)).toBe("new");
    expect(fresh).toHaveBeenCalledTimes(1);
  });
});

describe("the display loads", () => {
  it("a playbook edited on disk shows within the TTL, not before", async () => {
    const dir = await workspace();
    await write(dir, "one.yaml", playbook("Before"));
    expect(titleOf(await loadPlaybooksForDisplay(dir))).toBe("Before");
    await write(dir, "one.yaml", playbook("After"));
    expect(titleOf(await loadPlaybooksForDisplay(dir))).toBe("Before");
    vi.advanceTimersByTime(DISPLAY_CACHE_TTL_MS + 1);
    expect(titleOf(await loadPlaybooksForDisplay(dir))).toBe("After");
  });

  it("an execution read is never cached: a run started right after an edit sees the edit", async () => {
    const dir = await workspace();
    await write(dir, "one.yaml", playbook("Before"));
    expect(titleOf(await loadPlaybooksForDisplay(dir))).toBe("Before");
    await write(dir, "one.yaml", playbook("After"));
    expect(titleOf(await loadPlaybooks(dir))).toBe("After");
    expect(titleOf(await loadPlaybooksForDisplay(dir))).toBe("Before"); // the screen catches up later
  });

  it("the options are part of the key", async () => {
    const dir = await workspace();
    await write(dir, "one.yaml", playbook("One"));
    await mkdir(path.join(dir, PLAYBOOKS, "profiles", "extra"), { recursive: true });
    await write(dir, "profiles/extra/two.yaml", playbook("Two"));
    expect((await loadPlaybooksForDisplay(dir, { activeProfiles: [], includeGlobal: false })).entries).toHaveLength(1);
    expect((await loadPlaybooksForDisplay(dir, { activeProfiles: ["extra"], includeGlobal: false })).entries).toHaveLength(2);
  });

  it("turning a profile on or off shows at once", async () => {
    const dir = await workspace();
    await write(dir, "one.yaml", playbook("One"));
    await mkdir(path.join(dir, PLAYBOOKS, "profiles", "extra"), { recursive: true });
    await write(dir, "profiles/extra/two.yaml", playbook("Two"));
    {
      // setProjectProfile writes the user config of the test home (see test/isolated-paseo-home.ts).
      expect((await loadPlaybooksForDisplay(dir, { projectId: "p", includeGlobal: false })).entries).toHaveLength(1);
      await setProjectProfile("p", "extra", true);
      expect((await loadPlaybooksForDisplay(dir, { projectId: "p", includeGlobal: false })).entries).toHaveLength(2);
      await setProjectProfile("p", "extra", false);
      expect((await loadPlaybooksForDisplay(dir, { projectId: "p", includeGlobal: false })).entries).toHaveLength(1);
    }
  });

  it("a write to project_manager.json drops the cached listing", async () => {
    const dir = await workspace();
    await mkdir(path.join(dir, PLAYBOOKS, "project_manager"), { recursive: true });
    await write(dir, "project_manager/instructions.md", "Before\n");
    expect((await loadProjectPlaybooksManagerForDisplay(dir)).instructions).toBe("Before");
    await write(dir, "project_manager/instructions.md", "After\n");
    expect((await loadProjectPlaybooksManagerForDisplay(dir)).instructions).toBe("Before");
    await new ProjectPlaybooksManagerRegistry(path.join(dir, "project_manager.json")).write("p", { workspaceId: "w", agentId: "a" });
    expect((await loadProjectPlaybooksManagerForDisplay(dir)).instructions).toBe("After");
  });
});

describe("ProjectPlaybooksManagerRegistry", () => {
  it("reads through its cache and sees a change made outside it", async () => {
    const dir = await workspace();
    const file = path.join(dir, "project_manager.json");
    const registry = new ProjectPlaybooksManagerRegistry(file);
    expect(await registry.read("p")).toBeNull();
    await registry.write("p", { workspaceId: "w", agentId: "a" });
    expect(await registry.read("p")).toEqual({ workspaceId: "w", agentId: "a" });
    await writeFile(file, JSON.stringify({ p: { workspaceId: "w", agentId: "other-agent" } }));
    expect((await registry.read("p"))?.agentId).toBe("other-agent");
  });
});
