import { readFile, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const catalogSchema = z.object({
  version: z.literal(1),
  expiresAt: z.number(),
  pid: z.number().int().positive(),
  choices: z.array(z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    isolation: z.enum(["local", "worktree"]),
    metadata: z.record(z.string(), z.json()),
  })),
});

export async function workspaceExecutions() {
  const directory = join(process.env.PASEO_HOME ?? join(homedir(), ".paseo"), "plugin-data", "workspace-executions");
  const files = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const catalogs = await Promise.all(files.filter((file) => file.isFile() && file.name.endsWith(".json")).map(async ({ name }) => {
    try {
      const catalog = catalogSchema.parse(JSON.parse(await readFile(join(directory, name), "utf8")));
      if (catalog.expiresAt <= Date.now()) return [];
      process.kill(catalog.pid, 0);
      return catalog.choices.map((choice) => ({ ...choice, id: JSON.stringify([name, choice.id]) }));
    } catch {
      return [];
    }
  }));
  return catalogs.flat();
}

export type WorkspaceExecution = Awaited<ReturnType<typeof workspaceExecutions>>[number];
