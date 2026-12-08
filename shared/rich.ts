/**
 * Rich content in the ProjectPlaybooksManager's replies and in gate card bodies: Markdown images and tables, from text that
 * sub-agents wrote and is therefore untrusted. Pure and deterministic: the client renders only what this module
 * lets through, and everything else becomes plain text. See docs/adrs/2026-12-01-rich-content.md.
 */

/** Raster formats only: SVG can carry scripts and external references. */
export const RICH_IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
export const RICH_IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp"] as const;
/** Largest image shown, whatever its source (the same cap as images the human attaches). */
export const MAX_RICH_IMAGE_BYTES = 5 * 1024 * 1024;
/** Images shown per text; the rest stay text. */
export const MAX_RICH_IMAGES = 8;
export const MAX_TABLE_ROWS = 200;
export const MAX_TABLE_COLUMNS = 12;
export const MAX_CELL_CHARS = 500;

export type ImageSource =
  | { kind: "data"; uri: string }
  /** A remote image: never fetched until the human asks (a URL can carry data out). */
  | { kind: "remote"; uri: string; host: string }
  /** A file on the host, read by the server under allowed roots. */
  | { kind: "local"; path: string }
  | { kind: "blocked"; reason: "scheme" | "too-large" | "format" | "invalid" };

export type Align = "left" | "center" | "right";

export type RichBlock =
  | { kind: "markdown"; text: string }
  | { kind: "image"; alt: string; source: ImageSource }
  | { kind: "table"; header: string[]; align: Align[]; rows: string[][]; truncated: boolean };

const DATA_IMAGE = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/]*={0,2})$/i;

/** Where an image reference points, or why it is refused. */
export function classifyImage(target: string): ImageSource {
  const ref = target.trim().replace(/^<(.*)>$/, "$1");
  if (ref === "") return { kind: "blocked", reason: "invalid" };
  if (/^data:/i.test(ref)) {
    const match = DATA_IMAGE.exec(ref.replace(/\s+/g, ""));
    if (!match) return { kind: "blocked", reason: /^data:image\/svg/i.test(ref) ? "format" : "scheme" };
    // Base64 is 4 characters per 3 bytes.
    if (Math.floor((match[2]!.length * 3) / 4) > MAX_RICH_IMAGE_BYTES) return { kind: "blocked", reason: "too-large" };
    return { kind: "data", uri: ref.replace(/\s+/g, "") };
  }
  if (/^https:\/\//i.test(ref)) {
    try {
      const url = new URL(ref);
      if (url.username || url.password) return { kind: "blocked", reason: "invalid" };
      if (/\.svgz?$/i.test(url.pathname)) return { kind: "blocked", reason: "format" };
      return { kind: "remote", uri: url.toString(), host: url.host };
    } catch {
      return { kind: "blocked", reason: "invalid" };
    }
  }
  // An absolute path on the host (POSIX or a Windows drive); never a file: URL.
  if (/^(\/(?!\/)|[A-Za-z]:[\\/])/.test(ref) && !ref.includes("\0")) {
    const extension = ref.slice(ref.lastIndexOf(".") + 1).toLowerCase();
    return (RICH_IMAGE_EXTENSIONS as readonly string[]).includes(extension) ? { kind: "local", path: ref } : { kind: "blocked", reason: "format" };
  }
  return { kind: "blocked", reason: "scheme" };
}

/** `![alt](target)` or `![alt](target "title")` filling a whole line. */
const IMAGE_LINE = /^\s*!\[([^\]\n]*)\]\(\s*(<[^>\n]*>|[^\s)]*)(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)\s*$/;
const FENCE = /^\s{0,3}(```|~~~)/;
const TABLE_DELIMITER = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

function splitRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const cells: string[] = [];
  let current = "";
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (char === "\\" && text[index + 1] === "|") {
      current += "|";
      index++;
    } else if (char === "|") {
      cells.push(current.trim());
      current = "";
    } else current += char;
  }
  cells.push(current.trim());
  return cells;
}

function alignOf(cell: string): Align {
  const left = cell.startsWith(":");
  const right = cell.endsWith(":");
  return left && right ? "center" : right ? "right" : "left";
}

/** Defangs what the host's Markdown must never act on: inline images, raw HTML, links with a script-like scheme. */
export function sanitizeMarkdown(text: string): string {
  const out: string[] = [];
  let fenced = false;
  for (const line of text.split("\n")) {
    if (FENCE.test(line)) {
      fenced = !fenced;
      out.push(line);
      continue;
    }
    if (fenced) {
      out.push(line);
      continue;
    }
    out.push(sanitizeLine(line));
  }
  return out.join("\n");
}

function sanitizeLine(line: string): string {
  // Code spans stay as written: split on backtick runs and only touch the text outside them.
  return line
    .split(/(`+[^`]*`+)/)
    .map((part, index) => (index % 2 === 1 ? part : sanitizeInline(part)))
    .join("");
}

function sanitizeInline(text: string): string {
  return (
    text
      // An image inside a paragraph is not shown (only a line of its own is): keep its description as text.
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_all, alt: string) => (alt ? `[image: ${alt}]` : "[image]"))
      .replace(/!\[([^\]]*)\]\[[^\]]*\]/g, (_all, alt: string) => (alt ? `[image: ${alt}]` : "[image]"))
      // Raw HTML is shown as text, never interpreted.
      .replace(/<(?!(?:https?|mailto):[^\s<>]*>)(?=[A-Za-z!/?])/gi, "&lt;")
      // A link whose destination is not http(s), mailto or relative keeps its text only.
      .replace(/\[([^\]]*)\]\(\s*<?([^)\s>]*)>?[^)]*\)/g, (all, label: string, target: string) => (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(target) && !/^(https?|mailto):/i.test(target) ? label : all))
      // A reference definition with such a destination is dropped.
      .replace(/^\s*\[[^\]]+\]:\s*(?!https?:|mailto:)[A-Za-z][A-Za-z0-9+.-]*:\S*.*$/i, "")
  );
}

/** Splits a text into Markdown, image and table blocks. Never throws; text it cannot place stays Markdown (sanitized). */
export function parseRich(text: string): RichBlock[] {
  const lines = text.split("\n");
  const blocks: RichBlock[] = [];
  let pending: string[] = [];
  let images = 0;
  let fenced = false;
  const flush = () => {
    const joined = pending.join("\n");
    if (joined.trim() !== "") blocks.push({ kind: "markdown", text: sanitizeMarkdown(joined) });
    pending = [];
  };
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    if (FENCE.test(line)) fenced = !fenced;
    if (fenced || FENCE.test(line)) {
      pending.push(line);
      continue;
    }
    const image = IMAGE_LINE.exec(line);
    if (image) {
      flush();
      images++;
      blocks.push({ kind: "image", alt: image[1]!, source: images > MAX_RICH_IMAGES ? { kind: "blocked", reason: "too-large" } : classifyImage(image[2]!) });
      continue;
    }
    const next = lines[index + 1];
    if (line.includes("|") && next !== undefined && TABLE_DELIMITER.test(next) && next.includes("-")) {
      const header = splitRow(line);
      const delimiter = splitRow(next);
      if (header.length === delimiter.length && header.length >= 1) {
        flush();
        const rows: string[][] = [];
        let end = index + 2;
        while (end < lines.length && lines[end]!.trim() !== "" && lines[end]!.includes("|")) {
          rows.push(splitRow(lines[end]!));
          end++;
        }
        const width = Math.min(header.length, MAX_TABLE_COLUMNS);
        const cell = (value: string | undefined) => sanitizeInline((value ?? "").slice(0, MAX_CELL_CHARS));
        blocks.push({
          kind: "table",
          header: header.slice(0, width).map(cell),
          align: delimiter.slice(0, width).map(alignOf),
          rows: rows.slice(0, MAX_TABLE_ROWS).map((row) => Array.from({ length: width }, (_unused, column) => cell(row[column]))),
          truncated: rows.length > MAX_TABLE_ROWS || header.length > MAX_TABLE_COLUMNS,
        });
        index = end - 1;
        continue;
      }
    }
    pending.push(line);
  }
  flush();
  return blocks;
}
