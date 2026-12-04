import { describe, expect, it } from "vitest";
import type { RunSummary } from "../shared/types";
import { blocksOf, columnTone, openStepTones, columnAt, columnState, columnsOf, expandedBlocksOf, runState, stepState, summarizeGroup, toggleKey, worstState } from "./run-collapse";

type StepStatus = "pending" | "ready" | "running" | "waiting" | "queued" | "completed" | "failed" | "skipped";

/** A run of steps a, pr.build, pr.test, z; `pr` is a sub-playbook block. */
function run(id: string, statuses: Record<string, StepStatus | { status: StepStatus; dependencyWait?: boolean }>, extra: Partial<{ status: string; gateOn: string; paused: boolean; dependencyWait: boolean; updatedAt: string }> = {}): RunSummary {
  const ids = ["a", "pr.build", "pr.test", "z"];
  return {
    id,
    status: extra.status ?? "running",
    updatedAt: extra.updatedAt ?? "2026-12-02T10:00:00Z",
    pausedAt: extra.paused ? "2026-12-02T09:00:00Z" : null,
    after: {},
    batch: null,
    dependencyWait: extra.dependencyWait ? { since: "x", blockers: [] } : null,
    gates: extra.gateOn ? [{ id: "g", stepId: extra.gateOn, status: "pending", kind: "decide", decider: { by: "human" }, escalated: null }] : [],
    steps: Object.fromEntries(Object.entries(statuses).map(([key, value]) => [key, typeof value === "string" ? { status: value, dependencyWait: false } : { dependencyWait: false, ...value }])),
    playbook: { id: "p", title: "P", blocks: { pr: { title: "PR", playbook: "pr" } }, steps: ids.map((stepId) => ({ id: stepId, title: stepId, needs: [] })) },
  } as unknown as RunSummary;
}

describe("worstState", () => {
  it("orders failed, waiting, running, dependency, paused, done", () => {
    expect(worstState(["done", "paused", "dependency", "running", "waiting", "failed"])).toBe("failed");
    expect(worstState(["done", "running", "waiting"])).toBe("waiting");
    expect(worstState(["done", "dependency", "running"])).toBe("running");
    expect(worstState(["done", "paused", "dependency"])).toBe("dependency");
    expect(worstState(["done", "pending"])).toBe("done");
    expect(worstState([])).toBe("pending");
  });
});

describe("stepState", () => {
  it("maps statuses to tones; a gate and a slot queue are waiting; a dependency wait is its own", () => {
    const r = run("1", { a: "completed", "pr.build": { status: "running", dependencyWait: true }, "pr.test": "queued", z: "failed" }, { gateOn: "a" });
    expect(stepState(r, "a")).toBe("done");
    expect(stepState(r, "pr.build")).toBe("dependency");
    expect(stepState(r, "pr.test")).toBe("waiting");
    expect(stepState(r, "z")).toBe("failed");
    expect(stepState(r, "nope")).toBe("pending");
    expect(stepState(run("2", { a: "running" }, { gateOn: "a" }), "a")).toBe("waiting");
    expect(stepState(run("3", { a: "running" }, { paused: true }), "a")).toBe("paused");
  });
});

describe("columnsOf", () => {
  const r = run("1", {});
  const steps = r.playbook.steps;
  const blocks = blocksOf(r.playbook, steps);
  it("folds a block into one column by default", () => {
    const { columns, columnOfStep } = columnsOf(steps, blocks, new Set());
    expect(columns.map((c) => c.label)).toEqual(["a", "PR", "z"]);
    expect(columnOfStep).toEqual([0, 1, 1, 2]);
    expect(columns[1]!.stepIds).toEqual(["pr.build", "pr.test"]);
  });
  it("keeps every step of an expanded block", () => {
    const { columns, columnOfStep } = columnsOf(steps, blocks, new Set(["pr"]));
    expect(columns.map((c) => c.label)).toEqual(["a", "pr.build", "pr.test", "z"]);
    expect(columnOfStep).toEqual([0, 1, 2, 3]);
  });
  it("ignores nested prefixes and blocks of one step", () => {
    expect(blocksOf({ blocks: { "pr.lint": { title: "L", playbook: "l" } } } as never, steps)).toEqual([]);
    expect(blocksOf({ blocks: { pr: { title: "PR", playbook: "pr" } } } as never, [{ id: "pr.build" }])).toEqual([]);
  });
  it("puts the position of a folded step on its column, and Done after the last", () => {
    const { columnOfStep } = columnsOf(steps, blocks, new Set());
    expect(columnAt(columnOfStep, 3, 2)).toBe(1);
    expect(columnAt(columnOfStep, 3, 4)).toBe(3);
  });
  it("shows the worst state of a folded block, never hiding a failed or waiting step inside", () => {
    const column = columnsOf(steps, blocks, new Set()).columns[1]!;
    expect(columnState([run("1", { "pr.build": "running", "pr.test": "failed" })], column)).toBe("failed");
    expect(columnState([run("1", { "pr.build": "completed", "pr.test": "running" }, { gateOn: "pr.test" })], column)).toBe("waiting");
    expect(columnState([run("1", { "pr.build": "completed", "pr.test": "completed" })], column)).toBe("done");
    expect(columnState([run("1", {}), run("2", { "pr.build": "running" })], column)).toBe("running");
  });
});

describe("declared groups", () => {
  const r = run("1", {});
  const steps = r.playbook.steps;
  const withGroups = (groups: { id: string; title: string; steps: string[] }[]) => ({ ...r.playbook, groups });
  it("folds a group like a block, and tints it with the worst state of its steps", () => {
    const blocks = blocksOf({ blocks: {}, groups: [{ id: "start", title: "Start", steps: ["a", "pr.build"] }] }, steps);
    expect(blocks.map((b) => b.id)).toEqual(["start"]);
    const { columns } = columnsOf(steps, blocks, new Set());
    expect(columns.map((c) => c.label)).toEqual(["Start", "pr.test", "z"]);
    expect(columnState([run("1", { a: "completed", "pr.build": "failed" })], columns[0]!)).toBe("failed");
  });
  it("a group that holds a whole sub-playbook is one block, not two", () => {
    const blocks = blocksOf(withGroups([{ id: "merge", title: "Merge", steps: ["a", "pr.build", "pr.test"] }]), steps);
    expect(blocks.map((b) => b.id)).toEqual(["merge"]);
    expect(columnsOf(steps, blocks, new Set()).columns.map((c) => c.label)).toEqual(["Merge", "z"]);
  });
  it("ignores steps a run skipped, and a group left with one step", () => {
    expect(blocksOf(withGroups([{ id: "g", title: "G", steps: ["a", "z"] }]), [{ id: "a" }, { id: "x" }])).toEqual([]);
  });
});

describe("runState", () => {
  it("is failed, paused, waiting (gate), dependency, done or running", () => {
    expect(runState(run("1", {}, { status: "failed" }))).toBe("failed");
    expect(runState(run("1", {}, { status: "completed" }))).toBe("done");
    expect(runState(run("1", { a: "running" }, { paused: true }))).toBe("paused");
    expect(runState(run("1", { a: "running" }, { gateOn: "a" }))).toBe("waiting");
    expect(runState(run("1", { a: "running" }, { dependencyWait: true }))).toBe("dependency");
    expect(runState(run("1", { a: "running" }))).toBe("running");
    expect(runState(run("1", { a: "queued" }))).toBe("waiting");
  });
});

describe("summarizeGroup", () => {
  it("counts runs by state, names the current place and surfaces gates and failures", () => {
    const summary = summarizeGroup([
      run("1", { a: "completed", "pr.build": "running" }, { updatedAt: "2026-12-02T11:00:00Z" }),
      run("2", { a: "running" }, { gateOn: "a" }),
      run("3", { a: "failed" }, { status: "failed" }),
      run("4", { a: "running" }, { dependencyWait: true }),
      run("5", {}, { status: "completed" }),
    ]);
    expect(summary).toMatchObject({ runs: 5, needsYou: 1, running: 1, dependency: 1, failed: 1, done: 1, worst: "failed", current: "PR" });
    expect(summary.attention).toEqual([
      { title: "a", state: "waiting" },
      { title: "a", state: "failed" },
    ]);
  });
  it("names the step instead of the block once the block is expanded", () => {
    expect(summarizeGroup([run("1", { "pr.build": "running" })], new Set(["pr"])).current).toBe("pr.build");
  });
  it("is empty and pending without runs, and leaves pipelines out", () => {
    expect(summarizeGroup([])).toMatchObject({ runs: 0, worst: "pending", current: null });
  });
});

describe("expanded keys", () => {
  it("toggles a key and reads a playbook's blocks", () => {
    expect(toggleKey(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleKey(["a", "b"], "a")).toEqual(["b"]);
    expect([...expandedBlocksOf({ playbooks: [], blocks: ["p/pr", "q/x", "p/other"] }, "p")].sort()).toEqual(["other", "pr"]);
  });
});

describe("expanded group keeps each step's tone", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g"];
  const playbook = { steps: ids.map((id) => ({ id, title: id })), blocks: {}, groups: [{ id: "grp", title: "Group", steps: ids }] };
  const statuses = ["completed", "skipped", "running", "running", "running", "failed", "pending"];
  const run = {
    playbook,
    status: "running",
    pausedAt: null,
    after: {},
    gates: [{ id: "g", stepId: "c", status: "pending", kind: "decide", decider: { by: "human" }, escalated: null }],
    steps: Object.fromEntries(ids.map((id, i) => [id, { status: statuses[i], dependencyWait: id === "d" }])),
  } as unknown as RunSummary;
  const steps = playbook.steps as never;

  it("resolves one tone per step, and keeps the chip's aggregate", () => {
    const blocks = blocksOf(playbook as never, steps);
    const shape = columnsOf(playbook.steps as never, blocks, new Set(["grp"]));
    expect(openStepTones([run], shape.columns, blocks, new Set(["grp"]))).toEqual(["done", "skipped", "waiting", "dependency", "running", "failed", "pending"]);
    const folded = columnsOf(playbook.steps as never, blocks, new Set());
    expect(openStepTones([run], folded.columns, blocks, new Set())).toEqual([undefined]);
    expect(columnState([run], folded.columns[0]!)).toBe("failed");
  });

  it("does not tint steps outside an open group, nor those of a folded one", () => {
    const wide = { ...playbook, steps: [...playbook.steps, { id: "z", title: "z" }] };
    const wideRun = { ...run, playbook: wide, steps: { ...run.steps, z: { status: "running" } } } as unknown as RunSummary;
    const blocks = blocksOf(wide as never, wide.steps as never);
    const shape = columnsOf(wide.steps as never, blocks, new Set(["grp"]));
    expect(openStepTones([wideRun], shape.columns, blocks, new Set(["grp"])).at(-1)).toBeUndefined();
  });

  it("columnTone: skipped only when every run skipped it", () => {
    expect(columnTone([run], "b")).toBe("skipped");
    expect(columnTone([run, run], "f")).toBe("failed");
  });
});
