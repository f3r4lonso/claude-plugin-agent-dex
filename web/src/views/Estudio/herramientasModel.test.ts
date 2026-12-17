import { describe, expect, it } from "vitest";
import { toolsCatalog as catalog } from "./herramientasFixtures";
import {
  addCustomTool,
  chooseMode,
  grantLabel,
  herramientasKey,
  normalizeForSave,
  powerNotes,
  removeTool,
  suggestToolName,
  toggleTool,
  toolRows,
} from "./herramientasModel";
import { MSG } from "./mensajes";

describe("toolRows", () => {
  it("orders catalog rows with the dangerous grants first and marks checked ones", () => {
    const { catalogRows } = toolRows(catalog, ["Read", "Bash"]);
    expect(catalogRows[0]!.name).toBe("Bash");
    expect(catalogRows.at(-1)!.grant).toBe("none");
    expect(catalogRows.filter((r) => r.checked).map((r) => r.name).sort()).toEqual(["Bash", "Read"]);
    const names = catalogRows.map((r) => r.name);
    expect(names.indexOf("Write")).toBeLessThan(names.indexOf("Read"));
    expect(names.indexOf("WebSearch")).toBeLessThan(names.indexOf("Write"));
  });
  it("keeps entries outside the catalog as extra rows, with hints for case and typos", () => {
    const { catalogRows, extraRows } = toolRows(catalog, ["mcp__srv__t", "Bash(git:*)", "bash", "Raed", "Zzz"]);
    expect(catalogRows.some((r) => r.checked)).toBe(false);
    expect(extraRows.map((r) => r.name)).toEqual(["mcp__srv__t", "Bash(git:*)", "bash", "Raed", "Zzz"]);
    expect(extraRows.map((r) => r.suggestion)).toEqual([null, null, "Bash", "Read", null]);
  });
  it("has no catalog rows without a catalog", () => {
    const r = toolRows(null, ["Read"]);
    expect(r.catalogRows).toEqual([]);
    expect(r.extraRows.map((e) => e.name)).toEqual(["Read"]);
  });
});

describe("toggleTool", () => {
  it("appends a new tool at the end and keeps the rest untouched", () => {
    expect(toggleTool(["Write", "bash"], "Read")).toEqual(["Write", "bash", "Read"]);
  });
  it("removes an exact match and keeps order and casing of the others", () => {
    expect(toggleTool(["Write", "Read", "bash"], "Read")).toEqual(["Write", "bash"]);
  });
  it("replaces a case variant in place with the given spelling", () => {
    expect(toggleTool(["Write", "bash", "Read"], "Bash")).toEqual(["Write", "Bash", "Read"]);
  });
  it("does not mutate its input", () => {
    const a = ["Read"];
    toggleTool(a, "Write");
    expect(a).toEqual(["Read"]);
  });
});

describe("addCustomTool", () => {
  it("appends a trimmed entry", () => {
    expect(addCustomTool(["Read"], "  mcp__a__b ")).toEqual({ tools: ["Read", "mcp__a__b"], error: null });
  });
  it("rejects empty, comma, newline and long entries", () => {
    expect(addCustomTool(["Read"], "   ").error).toBe(MSG.toolsAddEmpty);
    expect(addCustomTool(["Read"], "a,b").error).toBe(MSG.toolsAddInvalid);
    expect(addCustomTool(["Read"], "a\nb").error).toBe(MSG.toolsAddInvalid);
    expect(addCustomTool(["Read"], "x".repeat(101)).error).toBe(MSG.toolsAddTooLong);
    expect(addCustomTool(["Read"], "x".repeat(100)).error).toBeNull();
    expect(addCustomTool(["Read"], "a,b").tools).toEqual(["Read"]);
  });
  it("ignores duplicates case-insensitively without an error", () => {
    expect(addCustomTool(["Read"], "read")).toEqual({ tools: ["Read"], error: null });
  });
});

describe("removeTool", () => {
  it("removes the exact entry only", () => {
    expect(removeTool(["Bash", "bash", "Read"], "bash")).toEqual(["Bash", "Read"]);
  });
});

describe("chooseMode", () => {
  it("all gives null", () => {
    expect(chooseMode("all", ["Read"], ["Read"])).toBeNull();
  });
  it("list starts from the original list, so toggling back loses nothing", () => {
    expect(chooseMode("list", null, ["Read", "Write"])).toEqual(["Read", "Write"]);
  });
  it("list without an original starts as an empty list, so the store matches the screen", () => {
    expect(chooseMode("list", null, null)).toEqual([]);
    expect(chooseMode("list", null, [])).toEqual([]);
  });
  it("list keeps the current non-empty list when there is no original", () => {
    expect(chooseMode("list", ["Read"], null)).toEqual(["Read"]);
  });
});

describe("normalizeForSave", () => {
  it("keeps a non-empty list and an empty list as they are (the store must match the screen)", () => {
    expect(normalizeForSave(["Read"])).toEqual(["Read"]);
    expect(normalizeForSave([])).toEqual([]);
  });
  it("drops blank entries and turns a list with * into null (all)", () => {
    expect(normalizeForSave(["Read", "  "])).toEqual(["Read"]);
    expect(normalizeForSave(["  "])).toEqual([]);
    expect(normalizeForSave(["Read", "*"])).toBeNull();
  });
});

describe("labels and keys", () => {
  it("translates grants and keys the panel by agent", () => {
    expect(grantLabel("none")).toBe("Sin permisos especiales");
    expect(grantLabel("files")).toBe("Archivos");
    expect(grantLabel("commands")).toBe("Comandos");
    expect(grantLabel("network")).toBe("Internet");
    expect(grantLabel("external")).toBe("Servicio externo");
    expect(grantLabel("weird")).toBe("weird");
    expect(herramientasKey("a")).toBe("herramientas-a");
  });
});

describe("suggestToolName", () => {
  it("finds the catalog name for case variants and typos", () => {
    expect(suggestToolName("bash", catalog)).toBe("Bash");
    expect(suggestToolName("Raed", catalog)).toBe("Read");
    expect(suggestToolName("WebFech", catalog)).toBe("WebFetch");
  });
  it("gives nothing for exact names, filtered known names, mcp and unrelated text", () => {
    expect(suggestToolName("Bash", catalog)).toBeNull();
    expect(suggestToolName("Bash(git:*)", catalog)).toBeNull();
    expect(suggestToolName("mcp__x__y", catalog)).toBeNull();
    expect(suggestToolName("Zzzzzz", catalog)).toBeNull();
    expect(suggestToolName("bash", null)).toBeNull();
  });
});

describe("powerNotes", () => {
  const texts = (o: string[] | null, c: string[] | null) => powerNotes(o, c, catalog).map((n) => n.text);
  it("notes Bash added", () => {
    const n = powerNotes(["Read"], ["Read", "Bash"], catalog);
    expect(n).toEqual([{ id: "tool:Bash", text: MSG.riskCommands, level: "high" }]);
  });
  it("notes writing tools but not read-only ones", () => {
    expect(texts(["Read"], ["Read", "Write"])).toEqual([MSG.riskFiles]);
    expect(texts(["Write"], ["Write", "Read", "Grep"])).toEqual([]);
  });
  it("notes network, external and mcp entries", () => {
    expect(texts(["Read"], ["Read", "WebSearch"])).toEqual([MSG.riskNetwork]);
    expect(texts(["Read"], ["Read", "mcp__s__t"])).toEqual([MSG.riskNetwork]);
    expect(powerNotes(["Read"], ["MCP__s__t"], catalog)[0]!.id).toBe("tool:MCP__s__t");
  });
  it("notes restricted to all", () => {
    expect(powerNotes(["Read"], null, catalog)).toEqual([
      { id: "tools:inherit-all", text: MSG.riskInheritAll, level: "high" },
    ]);
  });
  it("gives no note when reducing, staying equal or starting from all", () => {
    expect(texts(["Bash", "Read"], ["Read"])).toEqual([]);
    expect(texts(["Bash"], ["Bash"])).toEqual([]);
    expect(texts(null, ["Bash"])).toEqual([]);
    expect(texts(null, null)).toEqual([]);
    expect(texts([], ["Bash"])).toEqual([]);
    expect(texts(["*"], ["Bash"])).toEqual([]);
  });
  it("normalises like the server: case, whitespace, commas and filters", () => {
    expect(texts(["Bash"], ["bash"])).toEqual([]);
    expect(texts(["Read"], [" bash "])).toEqual([MSG.riskCommands]);
    expect(texts(["Read"], ["Read, Bash"])).toEqual([MSG.riskCommands]);
    expect(texts(["Bash"], ["Bash(git:*)"])).toEqual([]);
    expect(texts(["Read"], ["Bash(git:*)"])).toEqual([MSG.riskCommands]);
    expect(texts(["Read"], ["Read", "*"])).toEqual([MSG.riskInheritAll]);
    expect(texts(["Read"], [])).toEqual([MSG.riskInheritAll]);
  });
  it("uses a fallback grant table when the catalog is missing or lacks the name", () => {
    const cases: Array<[string, string]> = [
      ["Bash", MSG.riskCommands],
      ["PowerShell", MSG.riskCommands],
      ["Write", MSG.riskFiles],
      ["Edit", MSG.riskFiles],
      ["NotebookEdit", MSG.riskFiles],
      ["WebFetch", MSG.riskNetwork],
      ["WebSearch", MSG.riskNetwork],
      ["mcp__s__t", MSG.riskNetwork],
      [" bash ", MSG.riskCommands],
      ["WEBSEARCH", MSG.riskNetwork],
    ];
    const noTools = { ...catalog, tools: [] };
    for (const [tool, text] of cases) {
      expect(powerNotes(["Read"], ["Read", tool], null).map((n) => n.text)).toEqual([text]);
      expect(powerNotes(["Read"], ["Read", tool], noTools).map((n) => n.text)).toEqual([text]);
    }
    expect(powerNotes(["Read"], ["Read", "Bash"], null)[0]!.id).toBe("tool:Bash");
    expect(powerNotes(["Read"], ["Read", "Grep", "Whatever"], null)).toEqual([]);
  });
  it("lets a catalog entry win over the fallback", () => {
    const custom = { ...catalog, tools: [{ name: "Bash", risk: "x", grants: "none", readonly: false }] };
    expect(powerNotes(["Read"], ["Read", "Bash"], custom)).toEqual([]);
  });
  it("ignores unknown names", () => {
    expect(texts(["Read"], ["Read", "Whatever"])).toEqual([]);
  });
});
