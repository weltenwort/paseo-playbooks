import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** The Playbooks screen's preferences, kept by the host so they survive reloads and are shared by its clients. */
export const overviewSettings = defineSettings({
  id: "overview",
  scope: "host",
  version: 1,
  schema: z.object({
    sort: z.enum(["name", "activity", "status", "started"]).default("name"),
    /** Group the runs in one collapsible section per project (ADR 2026-12-01-overview-group-by-project). Off by default. */
    groupByProject: z.boolean().default(false),
    /** What the user unfolded in the Runs list (ADR 2026-12-02-collapsible-runs-panel): playbook ids, and `<playbook>/<block>` keys. Everything else is collapsed, so empty by default. */
    expanded: z.object({ playbooks: z.array(z.string()).default([]), blocks: z.array(z.string()).default([]) }).default({ playbooks: [], blocks: [] }),
    /** The tabs added with "+" next to Runs (ADR 2026-11-23-addable-panel-tabs). Read through normalizeOpenTabs, so a stale name is ignored. Empty by default: nobody starts with more than Runs. */
    openTabs: z.array(z.string()).default([]),
  }),
});
