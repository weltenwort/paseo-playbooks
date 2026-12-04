import { waitsForHuman } from "../shared/gates";
import { inBlock } from "../shared/collapse";
import { stepShortTitle, stepTitle } from "../shared/labels";
import { isActive, isPaused, isPipeline, type PlaybookSummary, type RunSummary, type StepSummary } from "../shared/types";

/**
 * Collapsing in the runs list (ADR 2026-12-02-collapsible-runs-panel): a playbook is one summary row until it is
 * expanded, and a block of steps is one column until it is expanded. Pure functions: the screen only draws.
 */

/** What a step, a block of steps or a run is doing, in the tones of the panel (blue running, amber waiting, teal dependency, violet paused, green done, red failed). */
export type CollapseState = "failed" | "waiting" | "running" | "dependency" | "paused" | "done" | "pending";

/** Worst first: what a collapsed block or playbook shows when its parts differ. A step waiting on a human is never outranked by one that runs. */
const WORST: readonly CollapseState[] = ["failed", "waiting", "running", "dependency", "paused", "done", "pending"];

/** The worst of the states; `pending` when there are none. */
export function worstState(states: Iterable<CollapseState>): CollapseState {
  let rank = WORST.length - 1;
  for (const state of states) rank = Math.min(rank, WORST.indexOf(state));
  return WORST[rank]!;
}

/** The state of one step of a run: an open gate or a slot queue is `waiting`; a running script step in a dependency wait is `dependency`. */
export function stepState(run: RunSummary, stepId: string): CollapseState {
  const step = run.steps[stepId];
  if (!step) return "pending";
  switch (step.status) {
    case "failed":
      return "failed";
    case "completed":
    case "skipped":
      return "done";
    case "pending":
      return "pending";
    default:
      break;
  }
  if (run.gates.some((gate) => gate.stepId === stepId && waitsForHuman(gate)) || step.status === "waiting" || step.status === "queued") return "waiting";
  if (isPaused(run)) return "paused";
  return step.status === "running" && step.dependencyWait ? "dependency" : "running";
}

/** The tone of one step once its block is open: a skipped step is its own muted tone, not the green of a done one. */
export type StepTone = CollapseState | "skipped";

export function stepTone(run: RunSummary, stepId: string): StepTone {
  return run.steps[stepId]?.status === "skipped" ? "skipped" : stepState(run, stepId);
}

/** The tone of a step column over some runs: its worst state; `skipped` only if no run did anything there but skip. */
export function columnTone(runs: readonly RunSummary[], stepId: string): StepTone {
  const tones = runs.map((run) => stepTone(run, stepId));
  const live = tones.filter((tone): tone is CollapseState => tone !== "skipped");
  return live.length === 0 && tones.length > 0 ? "skipped" : worstState(live);
}

/**
 * The tone of every column of an expanded block's steps (ADR 2026-12-02-collapsible-runs-panel): each step keeps its own
 * tone, and nothing but the chip carries the block's aggregate. Undefined for a folded block's column and for a step in
 * no block, which keep their previous look.
 */
export function openStepTones(runs: readonly RunSummary[], columns: readonly Column[], blocks: readonly ColumnBlock[], open: ReadonlySet<string>): (StepTone | undefined)[] {
  const inOpen = new Set(blocks.filter((block) => open.has(block.id)).flatMap((block) => block.stepIds));
  return columns.map((column) => (!column.block && column.stepIds.length === 1 && inOpen.has(column.stepIds[0]!) ? columnTone(runs, column.stepIds[0]!) : undefined));
}

/** A block of steps shown as one column when collapsed. `id` is stable per playbook (a sub-playbook's prefix). */
export interface ColumnBlock {
  id: string;
  title: string;
  stepIds: string[];
}

/** The steps a run's line shows: not after-tasks, nor steps its `when` skipped (a dev batch has no prd go). */
export function mainSteps(run: Pick<RunSummary, "playbook" | "steps">): StepSummary[] {
  return run.playbook.steps.filter((step) => !step.afterTask && !(step.when && run.steps[step.id]?.status === "skipped"));
}

/**
 * What can fold into one column: the playbook's declared `groups` (ADR 2026-12-02-step-groups), and its expanded
 * sub-playbooks, outermost level only (a nested one folds with its parent). A sub-playbook inside a group is part of
 * that group, not a block of its own. Only blocks with at least two of the given steps fold.
 */
export function blocksOf(playbook: { blocks: PlaybookSummary["blocks"]; groups?: PlaybookSummary["groups"] }, steps: readonly Pick<StepSummary, "id">[]): ColumnBlock[] {
  const shown = new Set(steps.map((step) => step.id));
  const found: ColumnBlock[] = [];
  const grouped = new Set<string>();
  for (const group of playbook.groups ?? []) {
    const stepIds = group.steps.filter((id) => shown.has(id));
    if (stepIds.length < 2) continue;
    stepIds.forEach((id) => grouped.add(id));
    found.push({ id: group.id, title: group.title, stepIds });
  }
  for (const [prefix, block] of Object.entries(playbook.blocks)) {
    if (prefix.includes(".")) continue;
    const stepIds = steps.filter((step) => inBlock(prefix, step.id)).map((step) => step.id);
    if (stepIds.length >= 2 && !stepIds.every((id) => grouped.has(id))) found.push({ id: prefix, title: block.title, stepIds });
  }
  return found;
}

/** The key under which the screen keeps that a block is expanded, per playbook. */
export function blockKey(playbookId: string, blockId: string): string {
  return `${playbookId}/${blockId}`;
}

export interface Column {
  label: string;
  /** The steps this column stands for: one, or every step of a collapsed block. */
  stepIds: string[];
  /** Set on the column of a collapsed block. */
  block?: ColumnBlock;
}

export interface Columns {
  columns: Column[];
  /** The column of each step, by its index in the steps given; the column after the last is the Done column. */
  columnOfStep: number[];
}

/**
 * The columns of a line: one per step, except that every block not in `expanded` is one column (its title) where
 * its steps are next to each other. A step that is in no block, or whose block is expanded, keeps its own column.
 */
export function columnsOf(steps: readonly StepSummary[], blocks: readonly ColumnBlock[], expanded: ReadonlySet<string>): Columns {
  const columns: Column[] = [];
  const columnOfStep: number[] = [];
  const folded = new Map(blocks.filter((block) => !expanded.has(block.id)).flatMap((block) => block.stepIds.map((id) => [id, block] as const)));
  for (const step of steps) {
    const block = folded.get(step.id);
    const last = columns.at(-1);
    if (block && last?.block === block) {
      last.stepIds.push(step.id);
    } else {
      columns.push(block ? { label: block.title, stepIds: [step.id], block } : { label: stepShortTitle(step), stepIds: [step.id] });
    }
    columnOfStep.push(columns.length - 1);
  }
  return { columns, columnOfStep };
}

/** Where a position on the full line (a step index, or past the last step for Done) falls once blocks are folded. */
export function columnAt(columnOfStep: readonly number[], doneColumn: number, position: number): number {
  return columnOfStep[position] ?? doneColumn;
}

/** The state a column shows over some runs: the worst state of its steps in all of them. */
export function columnState(runs: readonly RunSummary[], column: Column): CollapseState {
  return worstState(runs.flatMap((run) => column.stepIds.map((id) => stepState(run, id))));
}

/** The state of a whole run: what a person sees first. A completed run that is still wrapping up (an after-task) runs. */
export function runState(run: RunSummary): CollapseState {
  if (run.status === "failed" || run.status === "canceled") return "failed";
  if (run.status === "completed") return isActive(run) ? "running" : "done";
  if (isPaused(run)) return "paused";
  if (run.gates.some(waitsForHuman)) return "waiting";
  if (run.dependencyWait) return "dependency";
  const states = mainSteps(run).map((step) => stepState(run, step.id));
  if (states.includes("running")) return "running";
  if (states.includes("waiting")) return "waiting";
  return "running";
}

/** What a collapsed playbook row says: how many runs are in each state, where the live ones are, what needs a person. */
export interface GroupSummary {
  runs: number;
  /** Runs blocked on a human (an open gate), amber. */
  needsYou: number;
  /** Runs waiting for a free slot, amber. */
  queued: number;
  /** Runs only waiting on other PRs or runs, teal. */
  dependency: number;
  running: number;
  paused: number;
  failed: number;
  done: number;
  /** The worst state among the runs: the tone of the row. */
  worst: CollapseState;
  /** Where the most recently updated live run is: its furthest live step, or its block's title when that block is folded. */
  current: string | null;
  /** Steps a person has to look at: waiting on a human, or failed (title, deduplicated). */
  attention: { title: string; state: "waiting" | "failed" }[];
}

/** Titles shown in a row before "+N". */
export const ATTENTION_SHOWN = 3;

/**
 * The summary of a playbook's runs. A pipeline (a singleton's stage board) is not a run of its own and is left out.
 * `expanded` is the set of the playbook's block ids the user unfolded: a block not in it names the current place.
 */
export function summarizeGroup(runs: readonly RunSummary[], expanded: ReadonlySet<string> = new Set()): GroupSummary {
  const summary: GroupSummary = { runs: 0, needsYou: 0, queued: 0, dependency: 0, running: 0, paused: 0, failed: 0, done: 0, worst: "pending", current: null, attention: [] };
  const states: CollapseState[] = [];
  let latest: RunSummary | null = null;
  for (const run of runs) {
    if (isPipeline(run)) continue;
    summary.runs += 1;
    const state = runState(run);
    states.push(state);
    if (state === "failed") summary.failed += 1;
    else if (state === "done") summary.done += 1;
    else if (state === "paused") summary.paused += 1;
    else if (state === "dependency") summary.dependency += 1;
    else if (state === "waiting") (run.gates.some(waitsForHuman) ? (summary.needsYou += 1) : (summary.queued += 1));
    else summary.running += 1;
    if (state !== "done" && state !== "failed" && (latest === null || run.updatedAt > latest.updatedAt)) latest = run;
    for (const step of mainSteps(run)) {
      const stepWait = stepState(run, step.id);
      if (stepWait !== "failed" && !(stepWait === "waiting" && run.gates.some((gate) => gate.stepId === step.id && waitsForHuman(gate)))) continue;
      const title = stepTitle(step);
      if (!summary.attention.some((known) => known.title === title && known.state === stepWait)) summary.attention.push({ title, state: stepWait });
    }
  }
  summary.worst = worstState(states);
  if (latest) summary.current = currentPlace(latest, expanded);
  return summary;
}

/** The furthest live step of a run, named by its block when the block is folded; null when nothing is live. */
function currentPlace(run: RunSummary, expanded: ReadonlySet<string>): string | null {
  const steps = mainSteps(run);
  const live = steps.filter((step) => stepState(run, step.id) !== "done" && stepState(run, step.id) !== "pending");
  const step = live.at(-1);
  if (!step) return null;
  const block = blocksOf(run.playbook, steps).find((candidate) => candidate.stepIds.includes(step.id) && !expanded.has(candidate.id));
  return block ? block.title : stepTitle(step);
}

/** What the user unfolded, as the host keeps it (see `overviewSettings`). */
export interface Expanded {
  playbooks: readonly string[];
  blocks: readonly string[];
}

export const NOTHING_EXPANDED: Expanded = { playbooks: [], blocks: [] };

/** The list with `key` added when it is missing, removed when it is there. */
export function toggleKey(list: readonly string[], key: string): string[] {
  return list.includes(key) ? list.filter((known) => known !== key) : [...list, key];
}

/** The ids of a playbook's blocks the user unfolded, without the playbook prefix. */
export function expandedBlocksOf(expanded: Expanded, playbookId: string): Set<string> {
  const prefix = `${playbookId}/`;
  return new Set(expanded.blocks.filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length)));
}
