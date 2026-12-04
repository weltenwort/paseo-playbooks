import { describe, expect, it } from "vitest";
import { MAX_RICH_IMAGES, MAX_RICH_IMAGE_BYTES, MAX_TABLE_ROWS, classifyImage, parseRich, sanitizeMarkdown } from "./rich";

const PIXEL = "data:image/png;base64,iVBORw0KGgo=";

describe("classifyImage", () => {
  it("accepts raster data URLs, https URLs and absolute paths", () => {
    expect(classifyImage(PIXEL)).toEqual({ kind: "data", uri: PIXEL });
    expect(classifyImage("https://example.com/a.png?x=1")).toMatchObject({ kind: "remote", host: "example.com" });
    expect(classifyImage("/tmp/shot.PNG")).toEqual({ kind: "local", path: "/tmp/shot.PNG" });
    expect(classifyImage("C:\\shots\\a.jpg")).toMatchObject({ kind: "local" });
  });
  it("refuses scripts, other schemes, svg, http, file:, relative paths and credentials", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html;base64,PHNjcmlwdD4=", "vbscript:x", "http://example.com/a.png", "file:///etc/passwd", "../a.png", "a.png", "//evil.com/a.png", "https://u:p@example.com/a.png", ""]) {
      expect(classifyImage(bad).kind, bad).toBe("blocked");
    }
    expect(classifyImage("data:image/svg+xml;base64,PHN2Zz4=")).toEqual({ kind: "blocked", reason: "format" });
    expect(classifyImage("https://example.com/a.svg")).toEqual({ kind: "blocked", reason: "format" });
    expect(classifyImage("/tmp/notes.txt")).toEqual({ kind: "blocked", reason: "format" });
  });
  it("refuses an oversized data URL", () => {
    const big = `data:image/png;base64,${"A".repeat(Math.ceil(((MAX_RICH_IMAGE_BYTES + 10) * 4) / 3))}`;
    expect(classifyImage(big)).toEqual({ kind: "blocked", reason: "too-large" });
  });
});

describe("parseRich", () => {
  it("splits text, an image line and a table", () => {
    const blocks = parseRich(`Look:\n\n![shot](${PIXEL})\n\n| a | b |\n|:--|--:|\n| 1 | 2 |\n\nDone`);
    expect(blocks.map((block) => block.kind)).toEqual(["markdown", "image", "table", "markdown"]);
    expect(blocks[2]).toMatchObject({ header: ["a", "b"], align: ["left", "right"], rows: [["1", "2"]] });
  });
  it("leaves fenced code alone", () => {
    const blocks = parseRich("```\n![x](/tmp/a.png)\n<script>1</script>\n```");
    expect(blocks).toEqual([{ kind: "markdown", text: "```\n![x](/tmp/a.png)\n<script>1</script>\n```" }]);
  });
  it("caps the images shown and the rows of a table", () => {
    const images = parseRich(Array.from({ length: MAX_RICH_IMAGES + 2 }, () => `![](${PIXEL})`).join("\n\n"));
    expect(images.filter((block) => block.kind === "image" && block.source.kind === "data")).toHaveLength(MAX_RICH_IMAGES);
    const table = parseRich(`| a |\n|---|\n${Array.from({ length: MAX_TABLE_ROWS + 5 }, () => "| x |").join("\n")}`)[0];
    expect(table).toMatchObject({ kind: "table", truncated: true });
    expect((table as { rows: unknown[] }).rows).toHaveLength(MAX_TABLE_ROWS);
  });
});

describe("hostile content is neutralized", () => {
  it("never lets a hostile image reach the renderer as anything but a blocked note", () => {
    for (const target of ["javascript:alert", "data:text/html,<script>1</script>", "http://evil.example/p.png"]) {
      expect(parseRich(`![x](${target})`)).toEqual([{ kind: "image", alt: "x", source: expect.objectContaining({ kind: "blocked" }) }]);
    }
  });
  it("keeps a hostile image with parentheses as inert text", () => {
    const blocks = parseRich("![x](javascript:alert(1))");
    expect(blocks.every((block) => block.kind === "markdown")).toBe(true);
    expect(JSON.stringify(blocks)).not.toContain("javascript:");
  });
  it("turns inline images, raw HTML and script links into inert text", () => {
    const [block] = parseRich("a ![pic](https://evil.example/t.gif?d=secret) <script>alert(1)</script> <img src=x onerror=alert(1)> [go](javascript:alert(1)) [ok](https://example.com) <https://example.com/x>");
    const text = (block as { text: string }).text;
    expect(text).not.toContain("![");
    expect(text).not.toContain("evil.example");
    expect(text).not.toMatch(/<(script|img)/i);
    expect(text).not.toContain("javascript:");
    expect(text).toContain("[ok](https://example.com)");
    expect(text).toContain("<https://example.com/x>");
  });
  it("defangs reference-style images and definitions", () => {
    const text = sanitizeMarkdown("![x][r]\n\n[r]: javascript:alert(1)");
    expect(text).not.toContain("javascript:");
    expect(text).not.toContain("![");
  });
  it("sanitizes table cells and bounds their size", () => {
    const [table] = parseRich(`| h |\n|---|\n| <script>x</script>![a](https://evil.example/a.png)${"z".repeat(2000)} |`);
    const cell = (table as { rows: string[][] }).rows[0]![0]!;
    expect(cell).not.toMatch(/<script|evil\.example/);
    expect(cell.length).toBeLessThan(700);
  });
});
