import { waitsForHuman } from "../shared/gates";
import { isActive, isPaused, isPipeline, type RunSummary } from "../shared/types";

/** What a project's header counts: runs blocked on a human, waiting on dependencies, running, failed. */
export interface ProjectCounts {
  needsYou: number;
  waiting: number;
  running: number;
  failed: number;
}

export interface ProjectSection {
  id: string;
  label: string;
  runs: RunSummary[];
  counts: ProjectCounts;
}

/** Each run counts once, in the first state that fits: failed, needs a human, waiting on dependencies, running. Paused and done runs count nowhere. */
export function projectCounts(runs: RunSummary[]): ProjectCounts {
  const counts: ProjectCounts = { needsYou: 0, waiting: 0, running: 0, failed: 0 };
  for (const run of runs) {
    if (isPipeline(run)) continue;
    if (run.status === "failed" || run.status === "canceled") counts.failed += 1;
    else if (!isActive(run) || isPaused(run)) continue;
    else if (run.gates.some(waitsForHuman)) counts.needsYou += 1;
    else if (run.dependencyWait) counts.waiting += 1;
    else counts.running += 1;
  }
  return counts;
}

/**
 * One section per project, runs kept in the order given. Projects with a run blocked on a human
 * come first, then those with a failed run, then the rest by label.
 * `projectOf` is the project the run actually runs in, so a global playbook's runs land in their own project.
 */
export function groupByProject(runs: RunSummary[], projectOf: (run: RunSummary) => string, labelOf: (run: RunSummary) => string): ProjectSection[] {
  const sections = new Map<string, ProjectSection>();
  for (const run of runs) {
    const id = projectOf(run);
    const section = sections.get(id) ?? { id, label: labelOf(run), runs: [], counts: { needsYou: 0, waiting: 0, running: 0, failed: 0 } };
    section.runs.push(run);
    sections.set(id, section);
  }
  for (const section of sections.values()) section.counts = projectCounts(section.runs);
  const rank = (section: ProjectSection) => (section.counts.needsYou > 0 ? 0 : section.counts.failed > 0 ? 1 : 2);
  return [...sections.values()].sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));
}
