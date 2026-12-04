import { describe, expect, it } from "vitest";
import type { RunSummary } from "../shared/types";
import { blocksOf, columnsOf } from "./run-collapse";
import { runLine, runTone, toneColor, type Tone } from "./run-line";
import { semanticColor } from "./semantic-colors";
import type { Theme } from "./theme";

const theme = { colors: { foregroundMuted: "#888888", background: "#101012", surface1: "#1c1c1f", border: "#333" } } as unknown as Theme;

const ids = ["a", "b", "c", "d", "e", "f"];
const GROUPS = [{ id: "grp", title: "G", steps: ["b", "c", "d"] }];

function mk(over: Record<string, unknown>, statuses: Record<string, string>, groups = GROUPS): RunSummary {
  return {
    playbook: { steps: ids.map((id) => ({ id, title: id })), blocks: {}, groups },
    status: "running",
    pausedAt: null,
    after: {},
    gates: [],
    seenAt: null,
    steps: Object.fromEntries(ids.map((id) => [id, { status: statuses[id] ?? "pending" }])),
    ...over,
  } as unknown as RunSummary;
}

const base = { a: "completed", b: "completed", c: "failed", d: "skipped", e: "running" };
const STATES: { name: string; tone: Tone; semantic: "running" | "dependency" | "waiting" | "failed" | "done" | "paused"; run: () => RunSummary }[] = [
  { name: "running", tone: "running", semantic: "running", run: () => mk({}, { ...base, c: "completed" }) },
  { name: "dependency-waiting", tone: "dependency", semantic: "dependency", run: () => mk({ dependencyWait: { blockers: [] } }, { ...base, c: "completed" }) },
  { name: "waiting on a human", tone: "waiting", semantic: "waiting", run: () => mk({ gates: [{ id: "g", stepId: "c", status: "pending", kind: "decide", decider: { by: "human" }, escalated: null }] }, { ...base, c: "waiting" }) },
  { name: "failed", tone: "failed", semantic: "failed", run: () => mk({ status: "failed" }, base) },
  { name: "done", tone: "done", semantic: "done", run: () => mk({ status: "completed" }, { a: "completed", b: "completed", c: "completed", d: "completed", e: "completed", f: "completed" }) },
  { name: "paused", tone: "paused", semantic: "paused", run: () => mk({ pausedAt: "2026-12-02T09:00:00Z" }, { ...base, c: "completed" }) },
];

describe("the run's progress line is drawn in the run's state colour", () => {
  for (const state of STATES) {
    it(`${state.name}: one colour, with groups open, folded or absent`, () => {
      const colours = new Set<string>();
      for (const [groups, open] of [[GROUPS, ["grp"]], [GROUPS, []], [[], []]] as const) {
        const run = mk({}, {}, groups as never);
        const r = { ...state.run(), playbook: run.playbook } as RunSummary;
        expect(runTone(r, false)).toBe(state.tone);
        const blocks = blocksOf(r.playbook as never, r.playbook.steps as never);
        const { columnOfStep, columns } = columnsOf(r.playbook.steps as never, blocks, new Set(open));
        const line = runLine(theme, runTone(r, false), columnOfStep, columns.length, 4, [2, 4]);
        colours.add(line.color);
        expect(line.color).toBe(semanticColor(theme, state.semantic));
      }
      expect(colours.size).toBe(1);
    });
  }

  it("a done run that was opened is grey; a done run still wrapping up is working", () => {
    const done = STATES[4]!.run();
    expect(toneColor(theme, runTone({ ...done, seenAt: "2026-12-02T10:00:00Z" } as RunSummary, false))).toBe("#888888");
    expect(runTone(done, true)).toBe("running");
  });

  it("folding groups only moves the marks, never the colour", () => {
    const r = STATES[0]!.run();
    const blocks = blocksOf(r.playbook as never, r.playbook.steps as never);
    const folded = columnsOf(r.playbook.steps as never, blocks, new Set());
    const open = columnsOf(r.playbook.steps as never, blocks, new Set(["grp"]));
    const a = runLine(theme, "running", folded.columnOfStep, folded.columns.length, 4, [2, 4]);
    const b = runLine(theme, "running", open.columnOfStep, open.columns.length, 4, [2, 4]);
    expect(a.color).toBe(b.color);
    expect(a.marks.length).toBeLessThan(b.marks.length + 1);
  });
});
