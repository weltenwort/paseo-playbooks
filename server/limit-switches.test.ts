import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LimitSwitches, withSwitches } from "./limit-switches";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("LimitSwitches", () => {
  it("applies every limit by default and reports changes once", () => {
    const switches = new LimitSwitches();
    expect(switches.state("p")).toEqual({ burnRate: false, offHours: false });
    expect(switches.set("p", "offHours", true)).toBe(true);
    expect(switches.set("p", "offHours", true)).toBe(false);
    expect(switches.state("p")).toEqual({ burnRate: false, offHours: true });
    expect(switches.state("other")).toEqual({ burnRate: false, offHours: false });
    expect(switches.set("p", "offHours", false)).toBe(true);
    expect(switches.set("p", "burnRate", false)).toBe(false);
  });

  it("survives a restart, storing only what is off", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "switches-"));
    dirs.push(dir);
    const file = path.join(dir, "nested", "limit-switches.json");
    const first = new LimitSwitches(file);
    first.set("a", "burnRate", true);
    first.set("b", "offHours", true);
    first.set("b", "offHours", false);
    await first.save();
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ a: ["burnRate"] });
    expect(new LimitSwitches(file).state("a")).toEqual({ burnRate: true, offHours: false });
  });

  it("ignores a corrupt file", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "switches-"));
    dirs.push(dir);
    const file = path.join(dir, "limit-switches.json");
    writeFileSync(file, "{nope");
    expect(new LimitSwitches(file).state("a")).toEqual({ burnRate: false, offHours: false });
  });
});

describe("withSwitches", () => {
  const config = { steps: 3, playbooks: 2, quota: { pacing: true, usablePercent: 90, closedHours: { slots: [1] } } };
  it("returns the same config when nothing is off", () => {
    expect(withSwitches(config, { burnRate: false, offHours: false })).toBe(config);
  });
  it("drops pacing and caps when the burn rate limiting is off, keeping the closed hours", () => {
    expect(withSwitches(config, { burnRate: true, offHours: false })).toEqual({ steps: null, playbooks: null, quota: { pacing: false, usablePercent: 90, closedHours: { slots: [1] } } });
  });
  it("drops only the closed hours when the off hours are off", () => {
    expect(withSwitches(config, { burnRate: false, offHours: true })).toEqual({ steps: 3, playbooks: 2, quota: { pacing: true, usablePercent: 90, closedHours: null } });
  });
});
