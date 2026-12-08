import { open, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { MAX_RICH_IMAGE_BYTES, RICH_IMAGE_EXTENSIONS } from "../shared/rich";

/** The image type a file's first bytes show (png, jpeg, gif, webp), or null: the extension alone proves nothing. */
export function sniffImageType(head: Buffer): string | null {
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image/jpeg";
  if (head.length >= 6 && /^GIF8[79]a$/.test(head.subarray(0, 6).toString("latin1"))) return "image/gif";
  if (head.length >= 12 && head.subarray(0, 4).toString("latin1") === "RIFF" && head.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

function inside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

/**
 * Reads an image the ProjectPlaybooksManager or a gate body points at, as a data URL. The path must be absolute, resolve (symlinks
 * followed) to a regular file under one of `roots`, have an image extension and image bytes, and fit the size cap.
 * Anything else throws; the message never reveals what exists outside the roots.
 */
export async function readRichImage(input: { path: string }, roots: string[]): Promise<{ dataUrl: string; bytes: number }> {
  const refused = new Error("This image cannot be shown");
  if (!path.isAbsolute(input.path) || input.path.includes("\0")) throw refused;
  const extension = path.extname(input.path).slice(1).toLowerCase();
  if (!(RICH_IMAGE_EXTENSIONS as readonly string[]).includes(extension)) throw refused;
  let resolved: string;
  try {
    resolved = await realpath(input.path);
  } catch {
    throw refused;
  }
  const allowed = await Promise.all(roots.map((root) => realpath(root).catch(() => null)));
  if (!allowed.some((root) => root !== null && inside(root, resolved))) throw refused;
  const handle = await open(resolved, "r").catch(() => null);
  if (!handle) throw refused;
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size === 0 || info.size > MAX_RICH_IMAGE_BYTES) throw refused;
    const bytes = Buffer.alloc(info.size);
    const { bytesRead } = await handle.read(bytes, 0, info.size, 0);
    const data = bytes.subarray(0, bytesRead);
    const mime = sniffImageType(data);
    if (!mime) throw refused;
    return { dataUrl: `data:${mime};base64,${data.toString("base64")}`, bytes: bytesRead };
  } finally {
    await handle.close();
  }
}

/** Where images may be read from: the temp folder (where agents leave screenshots) and the workspaces the daemon lists. */
export function richImageRoots(workspaceDirs: string[], home: string): string[] {
  return [...new Set([tmpdir(), path.join(home, ".paseo", "worktrees"), ...workspaceDirs.filter((dir) => path.isAbsolute(dir))])];
}
