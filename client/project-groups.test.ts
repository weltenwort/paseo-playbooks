import { describe, expect, it } from "vitest";
import type { RunSummary } from "../shared/types";
import { groupByProject, projectCounts } from "./project-groups";

function run(id: string, project: string, extra: Partial<{ status: string; gate: boolean; wait: boolean; paused: boolean }> = {}): RunSummary {
  return {
    id,
    projectId: project,
    workspaceId: `${project}-ws`,
    status: extra.status ?? "running",
    after: {},
    pausedAt: extra.paused ? "2026-12-01T00:00:00Z" : null,
    gates: extra.gate ? [{ id: "g", status: "pending", decider: { by: "human" }, escalated: null }] : [],
    dependencyWait: extra.wait ? { since: "x", checkedAt: "x", blockers: [] } : null,
    playbook: {},
    batch: null,
  } as unknown as RunSummary;
}

describe("projectCounts", () => {
  it("counts each run once: failed, needs you, waiting, running", () => {
    const counts = projectCounts([run("a", "p"), run("b", "p", { gate: true }), run("c", "p", { wait: true }), run("d", "p", { status: "failed" }), run("e", "p", { paused: true }), run("f", "p", { status: "completed" })]);
    expect(counts).toEqual({ needsYou: 1, waiting: 1, running: 1, failed: 1 });
  });
});

describe("groupByProject", () => {
  const label = (r: RunSummary) => r.projectId.toUpperCase();
  it("puts blocked projects first, then failed, then by label; keeps run order", () => {
    const sections = groupByProject([run("1", "a"), run("2", "b", { status: "failed" }), run("3", "c", { gate: true }), run("4", "a")], (r) => r.projectId, label);
    expect(sections.map((s) => s.id)).toEqual(["c", "b", "a"]);
    expect(sections[2]!.runs.map((r) => r.id)).toEqual(["1", "4"]);
    expect(sections[2]!.label).toBe("A");
  });
  it("groups by the project given, so a global playbook's runs land in the project they run in", () => {
    const sections = groupByProject([run("1", "global"), run("2", "global")], (r) => (r.id === "1" ? "x" : "y"), (r) => r.id);
    expect(sections.map((s) => s.id)).toEqual(["x", "y"]);
  });
});
