import { waitsForHuman } from "../shared/gates";
import { isPaused, type RunSummary } from "../shared/types";
import { columnAt, mainSteps } from "./run-collapse";
import { semanticColor } from "./semantic-colors";
import type { Theme } from "./theme";

/**
 * What a run is doing, as a colour: blue working, amber waiting (a decision or a free slot), teal waiting on other
 * PRs or runs, green done and not opened yet, violet paused, grey done and opened, red failed or canceled.
 */
export type Tone = "running" | "waiting" | "dependency" | "paused" | "done" | "seen" | "failed";

/** The run's tone, from its state alone: never from its steps' own tones or from groups. */
export function runTone(run: RunSummary, activeRun: boolean): Tone {
  if (run.status === "completed") return activeRun ? "running" : run.seenAt ? "seen" : "done";
  if (run.status === "failed" || run.status === "canceled") return "failed";
  if (isPaused(run)) return "paused";
  if (run.gates.some(waitsForHuman)) return "waiting";
  if (run.dependencyWait) return "dependency";
  const stepStatuses = mainSteps(run).map((step) => run.steps[step.id]?.status);
  if (run.rateHold) return stepStatuses.includes("running") ? "running" : "paused";
  if (stepStatuses.includes("running")) return "running";
  if (stepStatuses.includes("queued")) return "waiting";
  return "running";
}

export function toneColor(theme: Theme, tone: Tone): string {
  switch (tone) {
    case "waiting":
    case "running":
    case "done":
    case "failed":
    case "paused":
    case "dependency":
      return semanticColor(theme, tone);
    default:
      return theme.colors.foregroundMuted;
  }
}

/**
 * What the progress line of a run is drawn with: ONE colour, the run's (its filled track, ticks and live marks), whatever
 * the groups or blocks, open or folded. Only the labels carry step and group tones. The columns only decide where the marks sit.
 */
export function runLine(theme: Theme, tone: Tone, columnOfStep: readonly number[], doneColumn: number, position: number, marks: readonly number[]) {
  return {
    color: toneColor(theme, tone),
    position: columnAt(columnOfStep, doneColumn, position),
    marks: [...new Set(marks.map((mark) => columnAt(columnOfStep, doneColumn, mark)))],
  };
}
