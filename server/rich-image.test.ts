import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAX_RICH_IMAGE_BYTES } from "../shared/rich";
import { readRichImage } from "./rich-image";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
let root: string;
let outside: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "rich-root-"));
  outside = await mkdtemp(path.join(tmpdir(), "rich-out-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
  await rm(outside, { recursive: true, force: true });
});

describe("readRichImage", () => {
  it("returns an image under a root as a data URL", async () => {
    await writeFile(path.join(root, "a.png"), PNG);
    const result = await readRichImage({ path: path.join(root, "a.png") }, [root]);
    expect(result.dataUrl).toBe(`data:image/png;base64,${PNG.toString("base64")}`);
  });
  it("refuses a path outside the roots, relative paths and traversal", async () => {
    await writeFile(path.join(outside, "a.png"), PNG);
    await expect(readRichImage({ path: path.join(outside, "a.png") }, [root])).rejects.toThrow();
    await expect(readRichImage({ path: "a.png" }, [root])).rejects.toThrow();
    await mkdir(path.join(root, "sub"));
    await expect(readRichImage({ path: path.join(root, "sub", "..", "..", path.basename(outside), "a.png") }, [root])).rejects.toThrow();
  });
  it("refuses a symlink that leaves the roots", async () => {
    await writeFile(path.join(outside, "a.png"), PNG);
    await symlink(path.join(outside, "a.png"), path.join(root, "link.png"));
    await expect(readRichImage({ path: path.join(root, "link.png") }, [root])).rejects.toThrow();
  });
  it("refuses non-images, wrong extensions, svg and oversized files", async () => {
    await writeFile(path.join(root, "fake.png"), "<script>alert(1)</script>");
    await writeFile(path.join(root, "notes.txt"), PNG);
    await writeFile(path.join(root, "a.svg"), "<svg/>");
    await writeFile(path.join(root, "big.png"), Buffer.concat([PNG, Buffer.alloc(MAX_RICH_IMAGE_BYTES)]));
    for (const name of ["fake.png", "notes.txt", "a.svg", "big.png"]) await expect(readRichImage({ path: path.join(root, name) }, [root])).rejects.toThrow();
  });
});
