import { isDarkColor } from "./analytics-chart";
import type { LaneTone } from "./lane-tone";

/** Violet of a paused run: the host theme has none, so one per surface (contrast on its surface: about 7:1 dark, 5.7:1 light). */
export const PAUSED_DARK = "#a78bfa";
export const PAUSED_LIGHT = "#7c3aed";

/**
 * Muted cyan-green of a run that waits on other PRs or runs (ADR 2026-12-01-dependency-wait). Its distance to the done green (#3ecf8e) is
 * ΔE 42 in dark (a classic teal, #2dd4bf, was 24: too close) and 53 in light; to the running blue 57 and 60. Contrast on its surface: 6.5:1 dark, 4.2:1 light.
 */
export const DEPENDENCY_DARK = "#46c2cb";
export const DEPENDENCY_LIGHT = "#0b7285";

export function pausedColor(surface: string): string {
  return isDarkColor(surface) ? PAUSED_DARK : PAUSED_LIGHT;
}

/** Order of tones under "Status": what needs a look first. Paused sits right after running, before the ended runs. */
export const TONE_RANK: Record<LaneTone, number> = { waiting: 0, running: 1, dependency: 2, paused: 3, failed: 4, done: 5, seen: 6 };
