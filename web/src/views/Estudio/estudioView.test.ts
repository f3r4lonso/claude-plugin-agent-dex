import { describe, expect, it } from "vitest";
import { initialState, reduce, type EditorState } from "./estudioState";
import { fileTextForPanel, nextTabIndex, studioHref, tabIds, TABS, viewState } from "./estudioView";
import { TAB_LABELS } from "./mensajes";
import type { AgentDocOut } from "./studioTypes";

const doc: AgentDocOut = {
  id: "a",
  scope: "user",
  editable: true,
  read_only_reason: null,
  display_path: "~/.claude/agents/a.md",
  hash: "h",
  mtime: 1,
  frontmatter: { name: "a", description: "Use me", model: "sonnet", color: null, tools: ["Read", "Grep"], skills: [], extra_keys: [] },
  body: "Hello",
  sections: [],
  managed_blocks: {},
  warnings: [],
};

function loadedState(over: Partial<AgentDocOut> = {}): EditorState {
  let s = reduce(initialState(), { type: "load/start", agentId: "a", requestId: 1 });
  s = reduce(s, { type: "load/ok", doc: { ...doc, ...over }, requestId: 1 });
  return s;
}

describe("nextTabIndex", () => {
  it("moves right and wraps", () => {
    expect(nextTabIndex("ArrowRight", 0, 7)).toBe(1);
    expect(nextTabIndex("ArrowRight", 6, 7)).toBe(0);
  });
  it("moves left and wraps", () => {
    expect(nextTabIndex("ArrowLeft", 3, 7)).toBe(2);
    expect(nextTabIndex("ArrowLeft", 0, 7)).toBe(6);
  });
  it("jumps with Home and End", () => {
    expect(nextTabIndex("Home", 4, 7)).toBe(0);
    expect(nextTabIndex("End", 2, 7)).toBe(6);
  });
  it("keeps the current tab for other keys or an empty list", () => {
    expect(nextTabIndex("Enter", 2, 7)).toBe(2);
    expect(nextTabIndex("ArrowRight", 0, 0)).toBe(0);
  });
});

describe("tabs and ids", () => {
  it("has the seven tabs in order", () => {
    expect(TABS.map((t) => t.label)).toEqual([...TAB_LABELS]);
    expect(TABS).toHaveLength(7);
  });
  it("builds stable, distinct DOM ids that are safe for any agent id", () => {
    const a = tabIds("my agent/x:1");
    expect(tabIds("my agent/x:1")).toEqual(a);
    expect(new Set([...a.tabs, ...a.panels]).size).toBe(14);
    for (const id of [...a.tabs, ...a.panels]) expect(id).toMatch(/^[\w-]+$/);
  });
});

describe("viewState", () => {
  it("maps phases to the four views", () => {
    expect(viewState(initialState())).toBe("loading");
    expect(viewState({ ...initialState(), phase: "error" })).toBe("error");
    expect(viewState(loadedState({ editable: false, read_only_reason: "x" }))).toBe("readonly");
    expect(viewState(loadedState())).toBe("editing");
    expect(viewState({ ...loadedState(), phase: "guardando" })).toBe("editing");
    expect(viewState({ ...loadedState(), phase: "conflicto" })).toBe("editing");
  });
});

describe("studioHref", () => {
  it("encodes the id", () => {
    expect(studioHref("abc")).toBe("#/estudio/abc");
    expect(studioHref("a b/c")).toBe("#/estudio/a%20b%2Fc");
  });
});

describe("fileTextForPanel", () => {
  it("prefers the current validation rendered file", () => {
    let s = loadedState();
    s = reduce(s, {
      type: "validate/ok",
      result: { ok: true, errors: [], warnings: [], rendered_file: "RENDERED" },
      version: s.draftVersion,
      generation: 1,
    });
    expect(fileTextForPanel(s)).toBe("RENDERED");
  });
  it("rebuilds the file from the draft otherwise", () => {
    const text = fileTextForPanel(loadedState());
    expect(text).toContain("name: a");
    expect(text).toContain("description: Use me");
    expect(text).toContain("tools: Read, Grep");
    expect(text.startsWith("---\n")).toBe(true);
    expect(text.trimEnd().endsWith("Hello")).toBe(true);
  });
  it("is empty while nothing is loaded", () => {
    expect(fileTextForPanel(initialState())).toBe("");
  });
});
