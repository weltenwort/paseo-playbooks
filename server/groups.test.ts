import { cp, mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { summarizeRun, type Playbook, type Run } from "../shared/types";
import { completeStep, newRun, readySteps, recordReport, startAttempt, endTurn } from "./engine";
import { loadPlaybooks } from "./loader";

const EXAMPLES = path.resolve(__dirname, "..", "examples");
const temps: string[] = [];
afterEach(async () => {
  await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function load(files: Record<string, string>, id = "p"): Promise<{ playbook: Playbook | null; errors: string[] }> {
  const dir = await mkdtemp(path.join(tmpdir(), "groups-"));
  temps.push(dir);
  const root = path.join(dir, ".paseo/playbooks");
  await mkdir(root, { recursive: true });
  await cp(path.join(EXAMPLES, ".paseo/plugins/playbooks/roles"), path.join(root, "roles"), { recursive: true });
  for (const [name, content] of Object.entries(files)) await writeFile(path.join(root, name), content);
  const entry = (await loadPlaybooks(dir)).entries.find((candidate) => candidate.id === id)!;
  return { playbook: entry.playbook, errors: entry.errors };
}

const step = (id: string, extra = "") => `  - id: ${id}\n    role: { name: reviewer }\n${extra}`;
const STEPS = ["a", "b", "c", "d", "e"].map((id, index, all) => step(id, index > 0 ? `    needs: [${all[index - 1]}]\n` : "")).join("");
const withGroups = (groups: string) => `groups:\n${groups}steps:\n${STEPS}`;

describe("groups: loading", () => {
  it("accepts a group of 3 steps; the title falls back to the id; a playbook without groups has none", async () => {
    const { playbook, errors } = await load({ "p.yaml": withGroups("  - { id: build, title: Build and test, steps: [b, c, d] }\n  - { id: tail_end, steps: [e] }\n") });
    expect(errors).toEqual([]);
    expect(playbook!.groups).toEqual([
      { id: "build", title: "Build and test", steps: ["b", "c", "d"] },
      { id: "tail_end", title: "Tail_end", steps: ["e"] },
    ]);
    expect((await load({ "p.yaml": `steps:\n${STEPS}` })).playbook!.groups).toEqual([]);
  });

  it("a group may hold a playbook: step and plain steps: it lists all of the sub-playbook's steps", async () => {
    const { playbook, errors } = await load({
      "sub.yaml": `steps:\n${step("x")}${step("y", "    needs: [x]\n")}`,
      "p.yaml": `groups:\n  - { id: merge, title: Merge, steps: [a, fix, b] }\nsteps:\n${step("a")}  - id: fix\n    needs: [a]\n    playbook: { name: sub }\n${step("b", "    needs: [fix]\n")}${step("c", "    needs: [b]\n")}`,
    });
    expect(errors).toEqual([]);
    expect(playbook!.groups).toEqual([{ id: "merge", title: "Merge", steps: ["a", "fix.x", "fix.y", "b"] }]);
    expect(Object.keys(playbook!.blocks)).toEqual(["fix"]);
  });

  const refused: Array<[string, string, string]> = [
    ["a step in two groups", "  - { id: g1, steps: [a, b] }\n  - { id: g2, steps: [b, c] }\n", 'groups.g2: step "b" is already in group "g1"'],
    ["an unknown step id", "  - { id: g1, steps: [a, nope] }\n", 'groups.g1: unknown step "nope" (a group lists steps of `steps`, not after-tasks)'],
    ["a non-contiguous group", "  - { id: g1, steps: [a, c] }\n", 'groups.g1: not contiguous: "b" sits between "a" and "c" in the steps list'],
    ["steps out of file order", "  - { id: g1, steps: [c, b] }\n", "groups.g1: steps must be listed in the order of the `steps` list (b, c)"],
    ["a duplicate group id", "  - { id: g1, steps: [a, b] }\n  - { id: g1, steps: [d, e] }\n", 'groups: duplicate group id "g1"'],
    ["an empty group", "  - { id: g1, steps: [] }\n", "groups.g1: no steps (a group lists at least one step)"],
    ["a group id that is a step id", "  - { id: c, steps: [a, b] }\n", "groups.c: the id is also a step id: name the group differently"],
    ["a step listed twice", "  - { id: g1, steps: [a, a] }\n", 'groups.g1: step "a" is listed twice'],
    ["a bad id", "  - { id: G1, steps: [a, b] }\n", 'groups: "G1": invalid id (lowercase letters, digits, - and _)'],
  ];
  it.each(refused)("refuses %s", async (_name, groups, message) => {
    const { playbook, errors } = await load({ "p.yaml": withGroups(groups) });
    expect(playbook).toBeNull();
    expect(errors.join("\n")).toContain(message);
  });

  it("refuses an unknown key in a group and an after-task as a member", async () => {
    expect((await load({ "p.yaml": withGroups("  - { id: g1, steps: [a, b], nest: [] }\n") })).errors.length).toBeGreaterThan(0);
    const after = await load({ "p.yaml": `groups:\n  - { id: g1, steps: [a, cleanup] }\nsteps:\n${step("a")}after:\n${step("cleanup", "    trigger: manual\n")}` });
    expect(after.errors.join("\n")).toContain('unknown step "cleanup"');
  });

  it("contiguity is the file order, not the graph: steps next to each other in the list with no needs between them are fine", async () => {
    const parallel = `steps:\n${step("a")}${step("b")}${step("c", "    needs: [a, b]\n")}`;
    const { playbook, errors } = await load({ "p.yaml": `groups:\n  - { id: g1, steps: [a, b] }\n${parallel}` });
    expect(errors).toEqual([]);
    expect(playbook!.groups[0]!.steps).toEqual(["a", "b"]);
    // a and c are neighbours in the graph (c needs a) but b sits between them in the list.
    const apart = await load({ "p.yaml": `groups:\n  - { id: g1, steps: [a, c] }\n${parallel}` });
    expect(apart.errors.join("\n")).toContain("not contiguous");
  });

  it("is exposed in the run summary the panel reads", async () => {
    const { playbook } = await load({ "p.yaml": withGroups("  - { id: build, steps: [b, c] }\n") });
    const run = newRun({ id: "r", playbook: playbook!, workspaceId: "w", workspaceDir: "/tmp", projectId: "p", branch: null, managerAgentId: "m", inputs: {}, now: "2026-12-02T10:00:00.000Z" });
    expect(summarizeRun(run).playbook.groups).toEqual([{ id: "build", title: "Build", steps: ["b", "c"] }]);
  });
});

/** Steps a..e with a self loop in c..d, a goto back to c from outside the group, a goto to a, a skipped step and an end. */
const LOOPY = (groups: string) => `${groups}inputs:
  mode: { default: fast }
steps:
${step("a", "    outcomes: [success]\n")}${step("b", "    needs: [a]\n")}${step("skipme", "    needs: [b]\n    when: { mode: slow }\n")}${step("c", "    needs: [b, skipme]\n")}${step("d", "    needs: [c]\n    outcomes: [pass, retry]\n    on:\n      retry: { goto: d, max_loops: 3 }\n")}${step("e", "    needs: [d]\n    outcomes: [done, more, back, stop]\n    on:\n      more: { goto: c, max_loops: 2 }\n      back: { goto: a, max_loops: 2 }\n      stop: end\n")}`;

const SCRIPT: Array<[string, string]> = [
  ["a", "success"], ["b", "success"], ["c", "success"], ["d", "retry"], ["d", "retry"], ["d", "pass"],
  ["e", "more"], // from outside the group into its middle: the loops inside are not reset
  ["c", "success"], ["d", "retry"], ["d", "pass"],
  ["e", "back"], // backward across the group, to a step before it
  ["a", "success"], ["b", "success"], ["c", "success"], ["d", "pass"],
  ["e", "stop"],
];

function drive(playbook: Playbook): { trace: unknown[]; run: Run } {
  let clock = 0;
  const now = () => new Date(Date.UTC(2026, 10, 2, 12, 0, clock++)).toISOString();
  const run = newRun({ id: "r", playbook, workspaceId: "w", workspaceDir: "/tmp", projectId: "p", branch: null, managerAgentId: "m", inputs: {}, now: now() });
  const trace: unknown[] = [];
  for (const [stepId, outcome] of SCRIPT) {
    expect(readySteps(run)).toContain(stepId);
    const agentId = `agent-${trace.length}`;
    startAttempt(run, stepId, { agentId, brief: "", now: now(), readonlySnapshot: null });
    recordReport(run, agentId, { outcome, summary: "ok", outputs: {} }, now());
    endTurn(run, agentId, { turnEnd: "completed", lastMessage: null, now: now() });
    const result = completeStep(run, stepId, { outcome, now: now() });
    trace.push({
      stepId,
      outcome,
      result,
      ready: readySteps(run),
      statuses: Object.fromEntries(Object.entries(run.steps).map(([id, state]) => [id, [state.status, state.loop]])),
      loops: run.loops,
      allowance: run.loopAllowance,
      totals: run.loopTotals,
      gates: run.gates.map((gate) => [gate.kind, gate.stepId, gate.status]),
      status: run.status,
    });
  }
  return { trace, run };
}

describe("groups: presentation only", () => {
  it("scheduling, loops, needs, skipped steps and end are identical with and without groups", async () => {
    const plain = await load({ "p.yaml": LOOPY("") });
    const grouped = await load({ "p.yaml": LOOPY("groups:\n  - { id: middle, title: Middle, steps: [b, skipme, c, d] }\n  - { id: first, steps: [a] }\n") });
    expect(plain.errors).toEqual([]);
    expect(grouped.errors).toEqual([]);
    expect(grouped.playbook!.groups.map((group) => group.id)).toEqual(["middle", "first"]);
    // The loaded playbook differs only by its `groups`.
    expect({ ...grouped.playbook!, groups: [] }).toEqual(plain.playbook);
    const a = drive(plain.playbook!);
    const b = drive(grouped.playbook!);
    expect(b.trace).toEqual(a.trace);
    expect(b.run.status).toBe("completed");
    expect(b.run.steps.skipme!.status).toBe("skipped");
  });

  it("entering a group from outside does not reset the loop counters inside it (a sub-playbook block would)", async () => {
    const grouped = await load({ "p.yaml": LOOPY("groups:\n  - { id: middle, steps: [b, skipme, c, d] }\n") });
    const { run } = drive(grouped.playbook!);
    // d->d fired twice in the first pass and once after `e` went back to c from outside the group: 3, not reset to 1.
    expect(run.loops["d->d"]).toBe(3);
    expect(run.loops["e->c"]).toBe(1);
    expect(run.loopTotals["d->d"]).toBe(3);
    expect(run.gates).toEqual([]);
  });

  it("max_loops keeps its meaning: the fourth retry across passes opens the loop-limit gate", async () => {
    const grouped = await load({ "p.yaml": LOOPY("groups:\n  - { id: middle, steps: [b, skipme, c, d] }\n") });
    const run = newRun({ id: "r", playbook: grouped.playbook!, workspaceId: "w", workspaceDir: "/tmp", projectId: "p", branch: null, managerAgentId: "m", inputs: {}, now: "2026-12-02T10:00:00.000Z" });
    let clock = 0;
    const finish = (stepId: string, outcome: string) => {
      const agentId = `x-${clock}`;
      const now = new Date(Date.UTC(2026, 10, 2, 13, 0, clock++)).toISOString();
      startAttempt(run, stepId, { agentId, brief: "", now, readonlySnapshot: null });
      recordReport(run, agentId, { outcome, summary: "ok", outputs: {} }, now);
      endTurn(run, agentId, { turnEnd: "completed", lastMessage: null, now });
      return completeStep(run, stepId, { outcome, now });
    };
    for (const [stepId, outcome] of [["a", "success"], ["b", "success"], ["c", "success"], ["d", "retry"], ["d", "retry"], ["d", "pass"], ["e", "more"], ["c", "success"], ["d", "retry"], ["d", "retry"]] as const) finish(stepId, outcome);
    // 2 retries in the first pass + 2 after `e` came back from outside: the 4th goes over max_loops 3, counted across the passes.
    expect(run.gates.filter((gate) => gate.kind === "loop_limit")).toHaveLength(1);
  });
});
