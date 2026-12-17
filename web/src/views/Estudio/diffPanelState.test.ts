import { describe, expect, it } from "vitest";
import { closedPanel, panelReduce } from "./diffPanelState";
import type { DiffOut } from "./studioTypes";

const OUT: DiffOut = { changes: ["x"], hunks: [], risks: [], needs_confirmation: false };

describe("panelReduce", () => {
  it("opens loading, shows the result or the error, and closes", () => {
    let s = panelReduce(closedPanel, { type: "start" });
    expect(s).toEqual({ open: true, status: "loading" });
    s = panelReduce(s, { type: "ok", diff: OUT });
    expect(s).toEqual({ open: true, status: "ok", diff: OUT });
    s = panelReduce(s, { type: "start" });
    expect(s.status).toBe("loading");
    s = panelReduce(s, { type: "error", message: "Falló" });
    expect(s).toEqual({ open: true, status: "error", message: "Falló" });
    expect(panelReduce(s, { type: "close" })).toEqual(closedPanel);
  });

  it("ignores results that arrive when the panel is closed or not loading", () => {
    expect(panelReduce(closedPanel, { type: "ok", diff: OUT })).toBe(closedPanel);
    expect(panelReduce(closedPanel, { type: "error", message: "x" })).toBe(closedPanel);
  });
});
