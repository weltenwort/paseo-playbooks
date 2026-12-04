import { existsSync, readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/** The two limits a project can have switched off (ADR 2026-12-01-project-limit-switches): the burn rate limiting and the off hours (`closed_hours`). */
export type LimitSwitchKind = "burnRate" | "offHours";

export interface LimitSwitchState {
  burnRate: boolean;
  offHours: boolean;
}

/**
 * Which limits are switched off for which project, kept in `limit-switches.json` so a switch survives a restart. Only a switch that is off is stored;
 * a missing file or project means every limit applies. The switch does not edit the playbook defaults or the config: it only overrides what resolves.
 */
export class LimitSwitches {
  private off = new Map<string, Set<LimitSwitchKind>>();

  constructor(private readonly file: string | null = null) {
    if (file && existsSync(file)) {
      try {
        const parsed = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
        for (const [projectId, kinds] of Object.entries(parsed)) {
          if (!Array.isArray(kinds)) continue;
          const known = kinds.filter((kind): kind is LimitSwitchKind => kind === "burnRate" || kind === "offHours");
          if (known.length > 0) this.off.set(projectId, new Set(known));
        }
      } catch (error) {
        console.error("[playbooks] could not read limit-switches.json, every limit applies:", (error as Error).message);
      }
    }
  }

  isOff(projectId: string, kind: LimitSwitchKind): boolean {
    return this.off.get(projectId)?.has(kind) === true;
  }

  state(projectId: string): LimitSwitchState {
    return { burnRate: this.isOff(projectId, "burnRate"), offHours: this.isOff(projectId, "offHours") };
  }

  /** Switches a limit off (`off: true`) or back on; returns whether anything changed. */
  set(projectId: string, kind: LimitSwitchKind, off: boolean): boolean {
    const kinds = this.off.get(projectId) ?? new Set<LimitSwitchKind>();
    if (kinds.has(kind) === off) return false;
    if (off) kinds.add(kind);
    else kinds.delete(kind);
    if (kinds.size > 0) this.off.set(projectId, kinds);
    else this.off.delete(projectId);
    return true;
  }

  async save(): Promise<void> {
    if (!this.file) return;
    await mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(Object.fromEntries([...this.off].map(([projectId, kinds]) => [projectId, [...kinds].sort()]))), "utf8");
    await rename(tmp, this.file);
  }
}

/**
 * `config` with a project's switched-off limits removed: burn rate limiting off means no pacing and no step or run cap; off hours off means no closed
 * hours (neither the pacing nor the warden freezes on them). Returns `config` itself when nothing is off.
 */
export function withSwitches<Config extends { steps: number | null; playbooks: number | null; quota: { pacing: boolean; closedHours?: unknown } }>(config: Config, state: LimitSwitchState): Config {
  if (!state.burnRate && !state.offHours) return config;
  const quota = { ...config.quota, ...(state.burnRate ? { pacing: false } : {}), ...(state.offHours ? { closedHours: null } : {}) };
  return { ...config, ...(state.burnRate ? { steps: null, playbooks: null } : {}), quota };
}
