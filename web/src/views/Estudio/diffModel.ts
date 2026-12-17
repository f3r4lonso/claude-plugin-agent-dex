// Pure parsing of the server's unified diff (api/src/agent_dex/agent_editor/textdiff.py).
// Lines come without terminators: "--- antes", "+++ despues", "@@ -a,b +c,d @@", then " "/"+"/"-" lines.
import { diffMoreLines } from "./mensajes";

export type DiffRowKind = "add" | "del" | "ctx" | "hunk" | "meta";

export interface DiffRow {
  kind: DiffRowKind;
  text: string;
  oldNo?: number;
  newNo?: number;
}

export const MAX_DIFF_ROWS = 2000;

const HUNK_RE = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/** Cuts the list at `max` rows and appends one "y N lineas mas" row. Returns the same array when it fits. */
export function capRows(rows: DiffRow[], max: number = MAX_DIFF_ROWS): DiffRow[] {
  if (rows.length <= max) return rows;
  return [...rows.slice(0, max), { kind: "meta", text: diffMoreLines(rows.length - max) }];
}

/** Never throws: malformed headers, unprefixed lines, empty strings and CRLF leftovers all yield a row. */
export function parseHunks(lines: string[]): DiffRow[] {
  const rows: DiffRow[] = [];
  let inHunk = false;
  let oldNo: number | undefined;
  let newNo: number | undefined;
  for (const raw of lines) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (line.startsWith("@@")) {
      inHunk = true;
      const m = HUNK_RE.exec(line);
      oldNo = m ? Number(m[1]) : undefined;
      newNo = m ? Number(m[2]) : undefined;
      rows.push({ kind: "hunk", text: line });
    } else if (line.startsWith("\\")) {
      rows.push({ kind: "meta", text: line });
    } else if (!inHunk && (line.startsWith("--- ") || line.startsWith("+++ "))) {
      // File headers only exist before the first hunk; inside one "--- x" is a removed "-- x".
      rows.push({ kind: "meta", text: line.slice(4) });
    } else if (line.startsWith("+")) {
      rows.push({ kind: "add", text: line.slice(1), ...(newNo !== undefined ? { newNo } : {}) });
      if (newNo !== undefined) newNo++;
    } else if (line.startsWith("-")) {
      rows.push({ kind: "del", text: line.slice(1), ...(oldNo !== undefined ? { oldNo } : {}) });
      if (oldNo !== undefined) oldNo++;
    } else {
      const text = line.startsWith(" ") ? line.slice(1) : line;
      rows.push({
        kind: "ctx",
        text,
        ...(oldNo !== undefined ? { oldNo } : {}),
        ...(newNo !== undefined ? { newNo } : {}),
      });
      if (oldNo !== undefined) oldNo++;
      if (newNo !== undefined) newNo++;
    }
  }
  return capRows(rows);
}
