import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Herramientas, type HerramientasProps } from "./Herramientas";
import { canSave, initialState, isDirty, reduce, type EditorState } from "./estudioState";
import { toolsCatalog as catalog } from "./herramientasFixtures";
import { chooseMode, herramientasChangeToAction, normalizeForSave, toggleTool } from "./herramientasModel";
import { MSG } from "./mensajes";
import type { AgentDocOut } from "./studioTypes";

const base: HerramientasProps = {
  tools: ["Read", "Grep", "Write"],
  originalTools: ["Read", "Grep", "Write"],
  catalog,
  readOnly: false,
  extraKeys: [],
  onChange: () => {},
};
const render = (over: Partial<HerramientasProps> = {}) =>
  renderToStaticMarkup(createElement(Herramientas, { ...base, ...over }));
const ids = (html: string) => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!);
const inputTag = (html: string, name: string) =>
  [...html.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(`data-tool="${name}"`))!;
const count = (html: string, text: string) => html.split(text).length - 1;

describe("Herramientas", () => {
  it("shows a restricted list with checked rows, risk text and grant badges", () => {
    const html = render();
    expect(inputTag(html, "Read")).toContain("checked");
    expect(inputTag(html, "Write")).toContain("checked");
    expect(inputTag(html, "Bash")).not.toContain("checked");
    expect(count(html, 'type="checkbox"')).toBe(catalog.tools.length);
    expect(html).toContain("Lee archivos. No cambia nada.");
    expect(html).toContain("Crea o reemplaza archivos completos.");
    for (const l of ["Sin permisos especiales", "Archivos", "Comandos", "Internet"]) expect(html).toContain(l);
    expect(html).toContain(MSG.toolsModeLegend);
    expect(html).toMatch(/<input[^>]*type="radio"[^>]*checked[^>]*>/);
    expect(html).not.toContain(MSG.toolsRaisesPower);
  });

  it("in null mode selects 'Todas' and disables the list with the explanation", () => {
    const html = render({ tools: null, originalTools: null });
    const checkboxes = [...html.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)].map((m) => m[0]);
    expect(checkboxes.length).toBeGreaterThan(0);
    for (const c of checkboxes) {
      expect(c).toContain("disabled");
      expect(c).not.toContain("checked");
    }
    expect(html).toContain("Con &quot;Todas&quot; no hace falta elegir");
    expect(html).not.toContain(MSG.riskInheritAll);
  });

  it("warns about restricted to all in a status region above the list", () => {
    const html = render({ tools: null, originalTools: ["Read"] });
    const at = html.indexOf(MSG.riskInheritAll);
    expect(at).toBeGreaterThan(-1);
    expect(html.lastIndexOf('role="status"', at)).toBeGreaterThan(-1);
    expect(at).toBeLessThan(html.indexOf(MSG.toolsListLegend));
  });

  it("shows the Bash note and tags the row when Bash is added", () => {
    const html = render({ tools: ["Read", "Bash"], originalTools: ["Read"] });
    expect(html).toContain(MSG.riskCommands);
    expect(html.indexOf(MSG.riskCommands)).toBeLessThan(html.indexOf(MSG.toolsListLegend));
    expect(count(html, MSG.toolsRaisesPower)).toBe(1);
  });

  it("shows no note for reductions", () => {
    const html = render({ tools: ["Read"], originalTools: ["Read", "Bash"] });
    expect(html).not.toContain(MSG.riskCommands);
    expect(html).not.toContain(MSG.toolsRaisesPower);
  });

  it("lists tools outside the catalog with a label, remove button and hint", () => {
    const tools = ["Read", "mcp__srv__t", "Bash(git:*)", "bash"];
    const html = render({ tools, originalTools: tools });
    expect(html).toContain("mcp__srv__t");
    expect(html).toContain("Bash(git:*)");
    expect(count(html, MSG.toolsOutsideCatalog)).toBe(3);
    expect(count(html, 'aria-label="Quitar ')).toBe(3);
    expect(html).toContain("¿Querías decir &#x27;Bash&#x27;?");
  });

  it("offers the custom entry input", () => {
    const html = render();
    expect(html).toContain(MSG.toolsAddLabel);
    expect(html).toContain(MSG.toolsAddHelp);
  });

  it("shows the empty-selection message when the list is empty", () => {
    const html = render({ tools: [], originalTools: null });
    expect(html).toContain("Marca al menos una herramienta o elige &quot;Todas&quot;.");
    expect(html).toContain("No se guardará nada hasta que lo hagas.");
    expect(html).toMatch(/<input[^>]*id="herramientas-mode-list"[^>]*checked/);
    expect(html).not.toContain(MSG.riskInheritAll);
    for (const c of html.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)) expect(c[0]).not.toContain("disabled");
  });

  it("shows no empty message when the list is not empty", () => {
    expect(render()).not.toContain(MSG.toolsEmptyList);
  });

  it("drops blank rows and limits the add input to 100 characters", () => {
    const html = render({ tools: ["Read", "  "], originalTools: ["Read", "  "] });
    expect(html).not.toContain('aria-label="Quitar ');
    expect(html).toContain('maxLength="100"');
  });

  it("read-only disables every control and explains", () => {
    const html = render({ readOnly: true, tools: ["Read", "mcp__a__b"] });
    expect(html).toContain(MSG.toolsReadOnly);
    for (const t of html.match(/<(?:input|button)[^>]*>/g) ?? []) expect(t).toContain("disabled");
  });

  it("wires labels, fieldsets and aria-describedby to existing elements", () => {
    const html = render({ tools: ["Read", "Bash", "mcp__a__b"], originalTools: ["Read"] });
    expect(count(html, "<fieldset")).toBe(2);
    expect(count(html, "<legend")).toBe(2);
    const fors = [...html.matchAll(/<label[^>]* for="([^"]+)"/g)].map((m) => m[1]!);
    expect(fors.length).toBeGreaterThan(catalog.tools.length);
    for (const f of fors) expect(ids(html)).toContain(f);
    const refs = [...html.matchAll(/aria-describedby="([^"]+)"/g)].flatMap((m) => m[1]!.split(" "));
    expect(refs.length).toBeGreaterThan(catalog.tools.length);
    for (const r of refs) expect(ids(html)).toContain(r);
    expect(html).toContain('role="status"');
    expect(new Set(ids(html)).size).toBe(ids(html).length);
  });

  it("lists the other file options and says they are kept", () => {
    const html = render({ extraKeys: ["permissionMode", "hooks"] });
    expect(html).toContain(MSG.toolsExtraTitle);
    expect(html).toContain(MSG.toolsExtraText);
    expect(html).toContain("permissionMode");
    expect(html).toContain("hooks");
    expect(render()).not.toContain(MSG.toolsExtraTitle);
  });

  it("falls back to text entry when the catalog is missing", () => {
    const html = render({ catalog: null });
    expect(html).toContain(MSG.toolsCatalogError);
    expect(html).not.toContain(MSG.toolsOutsideCatalog);
    expect(html).toContain("Read");
  });
});

describe("store wiring", () => {
  const doc: AgentDocOut = {
    id: "a",
    scope: "user",
    editable: true,
    read_only_reason: null,
    display_path: "p",
    hash: "h",
    mtime: 1,
    frontmatter: { name: "A", description: "d", model: "sonnet", color: "red", tools: ["Read"], skills: ["s"], extra_keys: [] },
    body: "b",
    sections: [],
    managed_blocks: {},
    warnings: [],
  };
  it("changes only tools and marks the draft dirty", () => {
    let s = reduce(initialState(), { type: "load/start", agentId: "a", requestId: 1 });
    s = reduce(s, { type: "load/ok", doc, requestId: 1 });
    expect(isDirty(s)).toBe(false);
    const action = herramientasChangeToAction(["Read", "Bash"]);
    expect(action).toEqual({ type: "edit/tools", tools: ["Read", "Bash"] });
    expect(herramientasChangeToAction(null)).toEqual({ type: "edit/tools", tools: null });
    const next = reduce(s, action);
    expect(isDirty(next)).toBe(true);
    expect(next.draft?.frontmatter).toEqual({ ...s.draft?.frontmatter, tools: ["Read", "Bash"] });
    expect(next.draft?.body).toBe(s.draft?.body);
  });

  const loadedWith = (tools: string[] | null): EditorState => {
    const s0 = reduce(initialState(), { type: "load/start", agentId: "a", requestId: 1 });
    return reduce(s0, { type: "load/ok", doc: { ...doc, frontmatter: { ...doc.frontmatter, tools } }, requestId: 1 });
  };
  const edit = (s: EditorState, tools: string[] | null) => reduce(s, herramientasChangeToAction(tools));

  it("repro A: unchecking the last tool leaves [] in the store and blocks Save", () => {
    let s = edit(loadedWith(null), normalizeForSave(["Bash"]));
    expect(canSave(s)).toEqual({ ok: true });
    s = edit(s, normalizeForSave(toggleTool(["Bash"], "Bash")));
    expect(s.draft?.frontmatter?.tools).toEqual([]);
    expect(canSave(s)).toEqual({ ok: false, reason: MSG.saveDisabledToolsEmpty });
    s = edit(s, normalizeForSave(toggleTool([], "Read")));
    expect(s.draft?.frontmatter?.tools).toEqual(["Read"]);
    expect(canSave(s)).toEqual({ ok: true });
  });

  it("repro B: unchecking Read from [Read] leaves [] and blocks Save", () => {
    const s = edit(loadedWith(["Read"]), normalizeForSave(toggleTool(["Read"], "Read")));
    expect(s.draft?.frontmatter?.tools).toEqual([]);
    expect(isDirty(s)).toBe(true);
    expect(canSave(s).reason).toBe(MSG.saveDisabledToolsEmpty);
  });

  it("the Todas to Solo round trip restores the original list", () => {
    let s = edit(loadedWith(["Read", "Write"]), chooseMode("all", null, null));
    s = edit(s, chooseMode("list", null, ["Read", "Write"]));
    expect(s.draft?.frontmatter?.tools).toEqual(["Read", "Write"]);
    expect(isDirty(s)).toBe(false);
  });

  it("from null, picking Solo stores [] (dirty, Save blocked)", () => {
    const s = edit(loadedWith(null), chooseMode("list", null, null));
    expect(s.draft?.frontmatter?.tools).toEqual([]);
    expect(isDirty(s)).toBe(true);
    expect(canSave(s).ok).toBe(false);
  });
});
