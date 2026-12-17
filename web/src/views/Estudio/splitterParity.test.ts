import { describe, expect, it } from "vitest";
import fixture from "./splitterParity.fixture.json";
import { hasManagedMarkers, joinBody, splitBody } from "./instruccionesModel";
import { MSG } from "./mensajes";

// The fixture is produced by the SERVER code (api/tests/body_parity_fixture.py); see test_body_ts_parity.py.
interface Case {
  body: string;
  sections: { title: string | null; canonical: string | null; text: string }[];
  block: { error: boolean; inner?: string | null };
}
const cases = fixture as Case[];

describe("splitter parity with the server", () => {
  it("has a rich fixture", () => {
    expect(cases.length).toBeGreaterThanOrEqual(200);
  });

  it.each(cases.map((c, i) => [i, c] as const))("case %i agrees with the server", (_i, c) => {
    const m = splitBody(c.body);
    expect(joinBody(m)).toBe(c.body);

    // Compare sections: the TS model holds the text before the block; the server's last section includes it.
    const ts = m.sections.map((s) => ({ ...s }));
    if (m.block) {
      if (ts.length === 0) ts.push({ title: null, canonical: "rol", text: "" });
      ts[ts.length - 1]!.text += m.block.text;
    }
    const mine = ts.filter((s) => !(s.title === null && s.text === ""));
    // Known, deliberate difference: a heading inside the managed block splits a server section, but the tab
    // keeps the whole block atomic and never edits it, so only the bytes are compared in that case.
    const headingInBlock = m.block !== null && /^## /m.test(c.block.inner ?? "");
    if (headingInBlock) expect(c.sections.map((s) => s.text).join("")).toBe(c.body);
    else expect(mine).toEqual(c.sections);

    // Block detection.
    if (c.block.error) {
      expect(m.mode).toBe("free");
    } else if (c.block.inner === null || c.block.inner === undefined) {
      if (m.mode === "free") {
        // The server ignores fenced markers and open fences; the tab prefers free text for both.
        expect([MSG.instrBlockInFence, MSG.instrOpenFence]).toContain(m.reason);
      } else {
        expect(m.block).toBeNull();
      }
    } else if (m.mode === "guided") {
      expect(m.block).not.toBeNull();
      expect(m.block!.text).toContain(c.block.inner);
    } else {
      // Valid block the tab refuses to treat as guided: only when it is not at the end (or a fence is open).
      expect([MSG.instrBlockNotLast, MSG.instrOpenFence, MSG.instrBlockInFence]).toContain(m.reason);
      expect(hasManagedMarkers(c.body)).toBe(true);
    }
  });
});
