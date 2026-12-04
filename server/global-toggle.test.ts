import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GLOBAL_REPO } from "../shared/repos";
import { readProjectDefault, readProjectGlobal, readProjectProfiles, setProjectProfile } from "./config";
import { pluginDataDir } from "./data-dir";
import { loadPlaybooks, projectProfiles } from "./loader";

const temps: string[] = [];
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "global-toggle-"));
  temps.push(dir);
  return dir;
}

afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("@global per project", () => {
  it("persists as `global: false`, never in the active list, and leaves default alone", async () => {
    const file = path.join(await tempDir(), "config.yaml");
    expect(await readProjectGlobal("shop", file)).toBe(true);
    await setProjectProfile("shop", "louis", true, file);
    expect(await setProjectProfile("shop", GLOBAL_REPO, false, file)).toEqual(["louis"]);
    expect(await readFile(file, "utf8")).toMatch(/global: false/);
    expect(await readProjectGlobal("shop", file)).toBe(false);
    expect(await readProjectDefault("shop", file)).toBe(true);
    expect(await readProjectProfiles("shop", file)).toEqual(["louis"]);
    expect(await readProjectGlobal("blog", file)).toBe(true);
    await setProjectProfile("shop", GLOBAL_REPO, true, file);
    expect(await readProjectGlobal("shop", file)).toBe(true);
  });

  it("hides the library for a project that turned it off, and lists it as a row only when it has playbooks", async () => {
    const home = await tempDir();
    vi.stubEnv("PASEO_HOME", home);
    const workspace = await tempDir();
    expect((await projectProfiles(workspace, "shop")).profiles.map((p) => p.id)).toEqual(["default"]);
    const library = path.join(pluginDataDir(), "playbooks");
    await mkdir(library, { recursive: true });
    await writeFile(path.join(library, "smoke.yaml"), "steps:\n  - id: a\n    role: { name: r, prompt: go }\n");
    const rows = (await projectProfiles(workspace, "shop")).profiles;
    expect(rows.map((p) => [p.id, p.active])).toEqual([["default", true], [GLOBAL_REPO, true]]);
    expect((await loadPlaybooks(workspace, { projectId: "shop" })).entries.map((e) => e.repo)).toEqual([GLOBAL_REPO]);

    await setProjectProfile("shop", GLOBAL_REPO, false);
    expect((await projectProfiles(workspace, "shop")).profiles.find((p) => p.id === GLOBAL_REPO)?.active).toBe(false);
    expect((await loadPlaybooks(workspace, { projectId: "shop" })).entries).toEqual([]);
    expect((await loadPlaybooks(workspace, { projectId: "blog" })).entries).toHaveLength(1);
  });
});

describe("the global library and a project with no playbooks", () => {
  it("loads the shipped example for a fresh project, and does not block the starter", async () => {
    const { cp } = await import("node:fs/promises");
    const { createStarter } = await import("./starter");
    vi.stubEnv("PASEO_HOME", await tempDir());
    const library = path.join(pluginDataDir(), "playbooks");
    await cp(path.join(__dirname, "..", "examples", "global-playbooks"), library, { recursive: true });
    const fresh = await tempDir();
    const loaded = await loadPlaybooks(fresh, { projectId: "fresh" });
    const smoke = loaded.entries.find((entry) => entry.id === "@global:smoke");
    expect(smoke?.errors).toEqual([]);
    expect(smoke?.playbook?.steps.map((step) => step.id)).toEqual(["inspect"]);
    expect(await createStarter(fresh)).toContain(".paseo/plugins/playbooks/hello.yaml");
  });
});
