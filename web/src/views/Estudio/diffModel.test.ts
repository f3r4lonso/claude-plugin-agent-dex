import { describe, expect, it } from "vitest";
import { capRows, MAX_DIFF_ROWS, parseHunks } from "./diffModel";

// Shape produced by api/src/agent_dex/agent_editor/textdiff.py (difflib.unified_diff, lineterm="").
const REAL = [
  "--- antes",
  "+++ después",
  "@@ -1,5 +1,5 @@",
  " ---",
  "-name: revisor",
  "+name: revisor-2",
  " description: Revisa código",
  "--- una regla que empieza por guiones",
  "+nueva regla",
  " ---",
];

describe("parseHunks", () => {
  it("parses a real server diff with headers, hunk and numbered lines", () => {
    const rows = parseHunks(REAL);
    expect(rows.map((r) => r.kind)).toEqual(["meta", "meta", "hunk", "ctx", "del", "add", "ctx", "del", "add", "ctx"]);
    expect(rows[0]!.text).toBe("antes");
    expect(rows[1]!.text).toBe("después");
    expect(rows[3]).toMatchObject({ kind: "ctx", text: "---", oldNo: 1, newNo: 1 });
    expect(rows[4]).toMatchObject({ kind: "del", text: "name: revisor", oldNo: 2 });
    expect(rows[4]!.newNo).toBeUndefined();
    expect(rows[5]).toMatchObject({ kind: "add", text: "name: revisor-2", newNo: 2 });
    expect(rows[6]).toMatchObject({ kind: "ctx", oldNo: 3, newNo: 3 });
    // Inside a hunk a removed line that starts with "--" is a removal, not a header.
    expect(rows[7]).toMatchObject({ kind: "del", text: "-- una regla que empieza por guiones", oldNo: 4 });
    expect(rows[8]).toMatchObject({ kind: "add", newNo: 4 });
  });

  it("restarts numbering at each hunk header", () => {
    const rows = parseHunks(["@@ -1 +1 @@", "-a", "+b", "@@ -40,2 +40,2 @@", " x", "-y", "+z"]);
    expect(rows[4]).toMatchObject({ oldNo: 40, newNo: 40 });
    expect(rows[5]).toMatchObject({ kind: "del", oldNo: 41 });
    expect(rows[6]).toMatchObject({ kind: "add", newNo: 41 });
  });

  it("copes with malformed headers, unprefixed lines, empty strings, no-newline marks and CRLF leftovers", () => {
    const rows = parseHunks(["@@ nonsense @@", "+a", "plain", "", "\\ No newline at end of file", "-b\r", " c\r"]);
    expect(rows[0]).toMatchObject({ kind: "hunk" });
    expect(rows[1]).toMatchObject({ kind: "add", text: "a" });
    expect(rows[1]!.newNo).toBeUndefined();
    expect(rows[2]).toMatchObject({ kind: "ctx", text: "plain" });
    expect(rows[3]).toMatchObject({ kind: "ctx", text: "" });
    expect(rows[4]).toMatchObject({ kind: "meta" });
    expect(rows[5]).toMatchObject({ kind: "del", text: "b" });
    expect(rows[6]).toMatchObject({ kind: "ctx", text: "c" });
  });

  it("returns no rows for an empty diff", () => {
    expect(parseHunks([])).toEqual([]);
  });
});

describe("capRows", () => {
  it("keeps short lists as they are", () => {
    const rows = parseHunks(["@@ -1 +1 @@", "+a"]);
    expect(capRows(rows)).toBe(rows);
  });

  it("cuts at the cap and appends a Spanish remainder row", () => {
    const lines = ["@@ -0,0 +1,2500 @@"];
    for (let i = 0; i < 2500; i++) lines.push(`+line ${i}`);
    const rows = parseHunks(lines);
    expect(MAX_DIFF_ROWS).toBe(2000);
    expect(rows).toHaveLength(2001);
    expect(rows[2000]).toMatchObject({ kind: "meta", text: "y 501 líneas más" });
    expect(capRows(Array(3).fill(rows[1]!), 2).at(-1)!.text).toBe("y 1 línea más");
  });
});
