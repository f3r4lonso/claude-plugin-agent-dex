import { describe, expect, it } from "vitest";
import {
  colorOptions,
  descriptionCounter,
  fieldIssues,
  identidadChangeToAction,
  identidadKey,
  isCustomModel,
  modelChoice,
  modelInputChange,
  modelSelectState,
  OTHER_MODEL,
  serverIssueField,
  summaryMessages,
  modelOptions,
} from "./identidadModel";
import { initialState, isDirty, reduce, type EditorState } from "./estudioState";
import { MSG } from "./mensajes";
import { testCatalog as catalog } from "./identidadFixtures";
import type { AgentDocOut } from "./studioTypes";

const ok = { name: "revisor", description: "Úsalo cuando revises", model: null, color: null };
const levels = (r: ReturnType<typeof fieldIssues>, k: keyof typeof r) => r[k].map((i) => i.level);

describe("fieldIssues", () => {
  it("is empty for a good draft", () => {
    expect(Object.values(fieldIssues(ok, catalog, "revisor")).flat()).toEqual([]);
  });
  it("requires name and description", () => {
    const r = fieldIssues({ ...ok, name: " ", description: "" }, catalog, "x");
    expect(r.name[0]).toEqual({ level: "error", message: MSG.nameRequired });
    expect(r.description[0]).toEqual({ level: "error", message: MSG.descriptionRequired });
  });
  it("errors on names breaking the verified rule", () => {
    for (const n of ["-a", "a:b", "a b"]) {
      expect(levels(fieldIssues({ ...ok, name: n }, catalog, "z"), "name")).toContain("error");
    }
  });
  it("warns (not errors) for an unchanged name outside the recommendation", () => {
    const r = fieldIssues({ ...ok, name: "Revisor" }, catalog, "Revisor");
    expect(r.name).toEqual([{ level: "warning", message: MSG.nameRecommended }]);
  });
  it("errors for a changed name outside the recommendation", () => {
    expect(levels(fieldIssues({ ...ok, name: "Revisor2" }, catalog, "Revisor"), "name")).toEqual(["error"]);
  });
  it("warns on long description, unknown model and unknown color", () => {
    const r = fieldIssues({ ...ok, description: "a".repeat(1025), model: "gpt", color: "teal" }, catalog, "revisor");
    expect(r.description).toEqual([{ level: "warning", message: MSG.descriptionLong }]);
    expect(r.model).toEqual([{ level: "warning", message: MSG.modelUnknown }]);
    expect(r.color).toEqual([{ level: "warning", message: MSG.colorUnknown }]);
  });
  it("accepts aliases, inherit and valid ids", () => {
    for (const m of ["opus", "inherit", "claude-opus-4-1", "claude-sonnet-4[1m]"]) {
      expect(fieldIssues({ ...ok, model: m }, catalog, "revisor").model).toEqual([]);
    }
  });
  it("skips model and color checks without a catalog", () => {
    const r = fieldIssues({ ...ok, model: "zzz", color: "zzz" }, null, "revisor");
    expect(r.model).toEqual([]);
    expect(r.color).toEqual([]);
  });
});

describe("options", () => {
  it("model options: inherit first, aliases, no inherit alias", () => {
    const o = modelOptions(catalog, null);
    expect(o.map((x) => x.value)).toEqual(["", "sonnet", "opus", "haiku", "fable"]);
    expect(o[0]!.label).toBe(MSG.modelInherit);
  });
  it("keeps an unknown current value", () => {
    expect(modelOptions(catalog, "gpt-x").at(-1)).toEqual({
      value: "gpt-x",
      label: `gpt-x ${MSG.modelCurrent}`,
      isCurrent: true,
    });
  });
  it("does not add an option for inherit or an alias", () => {
    expect(modelOptions(catalog, "inherit")).toHaveLength(5);
    expect(modelOptions(catalog, "opus")).toHaveLength(5);
  });
  it("color options use Spanish labels and keep English values", () => {
    const o = colorOptions(catalog, null);
    expect(o[0]).toMatchObject({ value: "", label: MSG.colorNone });
    expect(o.find((x) => x.value === "blue")!.label).toBe("azul");
    expect(o).toHaveLength(9);
  });
  it("keeps an unknown current color", () => {
    expect(colorOptions(catalog, "teal").at(-1)).toEqual({
      value: "teal",
      label: `teal ${MSG.colorCurrent}`,
      isCurrent: true,
    });
  });
  it("isCustomModel", () => {
    expect(isCustomModel(null, catalog)).toBe(false);
    expect(isCustomModel("inherit", catalog)).toBe(false);
    expect(isCustomModel("opus", catalog)).toBe(false);
    expect(isCustomModel("claude-opus-4-1", catalog)).toBe(true);
    expect(isCustomModel("zzz", catalog)).toBe(true);
  });
  it("descriptionCounter", () => {
    expect(descriptionCounter("abc")).toEqual({ count: 3, over: false });
    expect(descriptionCounter("a".repeat(1024)).over).toBe(false);
    expect(descriptionCounter("a".repeat(1025)).over).toBe(true);
  });
});

describe("identidadChangeToAction", () => {
  const doc: AgentDocOut = {
    id: "r",
    scope: "user",
    editable: true,
    read_only_reason: null,
    display_path: "p",
    hash: "h",
    mtime: 1,
    frontmatter: { name: "r", description: "d", model: null, color: null, tools: null, skills: [], extra_keys: [] },
    body: "b",
    sections: [],
    managed_blocks: {},
    warnings: [],
  };
  function loaded(): EditorState {
    const s = reduce(initialState(), { type: "load/start", agentId: "r", requestId: 7 });
    return reduce(s, { type: "load/ok", doc, requestId: 7 });
  }
  it("returns the exact store action", () => {
    expect(identidadChangeToAction("color", "blue")).toEqual({ type: "edit/field", key: "color", value: "blue" });
    expect(identidadChangeToAction("model", null)).toEqual({ type: "edit/field", key: "model", value: null });
  });
  it("changes only that key and marks dirty", () => {
    const s0 = loaded();
    expect(isDirty(s0)).toBe(false);
    const s1 = reduce(s0, identidadChangeToAction("name", "nuevo"));
    expect(s1.draft!.frontmatter).toEqual({ ...s0.draft!.frontmatter, name: "nuevo" });
    expect(s1.draft!.body).toBe("b");
    expect(isDirty(s1)).toBe(true);
  });
});

// Real server texts, copied from api/src/agent_dex/agent_editor/risk.py (validate).
const SERVER = {
  nameMissing: "Falta el nombre: cada agente necesita uno.",
  nameInvalid: "El nombre 'a b' no es válido: Hasta 256 caracteres, sin ':' y sin empezar por '-'.",
  nameFormat: "Usa solo minúsculas, números y guiones.",
  nameTaken: "Ya existe un agente 'revisor' en tu carpeta de usuario.",
  nameShadow: "Hay otro 'revisor' en el proyecto; uno tapará al otro.",
  descMissing: "Falta la descripción: sin ella Claude no sabrá cuándo usar este agente.",
  descLong: "La descripción supera los 1.024 caracteres; es demasiado larga.",
  model: "Ese modelo no está en la lista; se guardará igual.",
  color: "No conozco el color 'teal'.",
  toolsInvalid: "Cada herramienta de la lista debe ser texto (por ejemplo, Read).",
  toolsAbsent: "Sin lista de herramientas, este agente puede usar todas.",
  toolUnknown: "No conozco la herramienta 'Rea'. ¿Querías decir 'Read'?",
  secret: "Parece que hay una clave en el texto (token). Quítala antes de guardar.",
};

describe("serverIssueField", () => {
  it("maps each known server message to its field", () => {
    expect(serverIssueField(SERVER.nameMissing)).toBe("name");
    expect(serverIssueField(SERVER.nameInvalid)).toBe("name");
    expect(serverIssueField(SERVER.nameFormat)).toBe("name");
    expect(serverIssueField(SERVER.nameTaken)).toBe("name");
    expect(serverIssueField(SERVER.nameShadow)).toBe("name");
    expect(serverIssueField(SERVER.descMissing)).toBe("description");
    expect(serverIssueField(SERVER.descLong)).toBe("description");
    expect(serverIssueField(SERVER.model)).toBe("model");
    expect(serverIssueField(SERVER.color)).toBe("color");
    expect(serverIssueField(SERVER.toolsInvalid)).toBe("tools");
    expect(serverIssueField(SERVER.toolsAbsent)).toBe("tools");
    expect(serverIssueField(SERVER.toolUnknown)).toBe("tools");
  });
  it("leaves secrets and unknown texts unmapped", () => {
    expect(serverIssueField(SERVER.secret)).toBeNull();
    expect(serverIssueField("Otra cosa")).toBeNull();
  });
});

describe("summaryMessages", () => {
  const none = { name: [], description: [], model: [], color: [] };
  it("hides a server error repeating an inline error of the same field", () => {
    const issues = fieldIssues({ ...ok, name: "" }, catalog, "x");
    const r = summaryMessages({ errors: [SERVER.nameMissing], warnings: [] }, issues);
    expect(r.errors).toEqual([]);
  });
  it("hides a server warning repeating an inline warning", () => {
    const issues = fieldIssues({ ...ok, description: "a".repeat(1025) }, catalog, "revisor");
    expect(summaryMessages({ errors: [], warnings: [SERVER.descLong] }, issues).warnings).toEqual([]);
  });
  it("keeps server-only errors (duplicate name) and secrets", () => {
    const r = summaryMessages({ errors: [SERVER.nameTaken, SERVER.secret], warnings: [SERVER.nameShadow] }, none);
    expect(r.errors).toEqual([SERVER.nameTaken, SERVER.secret]);
    expect(r.warnings).toEqual([SERVER.nameShadow]);
  });
  it("keeps a duplicate-name error even when a client name issue exists", () => {
    const issues = fieldIssues({ ...ok, name: "Revisor" }, catalog, "Revisor"); // client warning
    expect(summaryMessages({ errors: [SERVER.nameTaken], warnings: [SERVER.nameShadow] }, issues)).toEqual({
      errors: [SERVER.nameTaken],
      warnings: [SERVER.nameShadow],
    });
  });
  it("does not hide when levels differ", () => {
    const issues = fieldIssues({ ...ok, name: "Revisor" }, catalog, "Revisor"); // warning inline
    expect(summaryMessages({ errors: [SERVER.nameFormat], warnings: [] }, issues).errors).toEqual([SERVER.nameFormat]);
  });
  it("keeps other-field messages and dedupes inside the summary", () => {
    const r = summaryMessages({ errors: [SERVER.toolsInvalid, SERVER.toolsInvalid], warnings: [SERVER.toolsAbsent] }, none);
    expect(r.errors).toEqual([SERVER.toolsInvalid]);
    expect(r.warnings).toEqual([SERVER.toolsAbsent]);
  });
});

describe("model select state", () => {
  it("derives the select from the draft", () => {
    expect(modelSelectState(null, catalog, false).select).toBe("");
    expect(modelSelectState("inherit", catalog, false).select).toBe("");
    expect(modelSelectState("haiku", catalog, false)).toMatchObject({ select: "haiku", showInput: false });
    expect(modelSelectState("claude-x", catalog, false)).toMatchObject({ select: OTHER_MODEL, showInput: true, input: "claude-x" });
    expect(modelSelectState("gpt-x", catalog, false).select).toBe(OTHER_MODEL);
  });
  it("picking Otro from haiku keeps haiku in the input and the saved value", () => {
    expect(modelChoice(OTHER_MODEL, "haiku")).toEqual({ otherPicked: true });
    const st = modelSelectState("haiku", catalog, true);
    expect(st).toMatchObject({ select: OTHER_MODEL, showInput: true, input: "haiku", hint: false });
  });
  it("picking Otro from inherit shows an empty input with the hint", () => {
    const st = modelSelectState(null, catalog, true);
    expect(st).toMatchObject({ select: OTHER_MODEL, showInput: true, input: "", hint: true });
  });
  it("clearing the custom input means null and keeps the input visible with the hint", () => {
    expect(modelInputChange("")).toBe(null);
    expect(modelInputChange("claude-y")).toBe("claude-y");
    expect(modelSelectState(null, catalog, true).hint).toBe(true);
  });
  it("picking an alias or Heredar writes it and leaves Otro mode", () => {
    expect(modelChoice("opus", "haiku")).toEqual({ otherPicked: false, value: "opus" });
    expect(modelChoice("", "haiku")).toEqual({ otherPicked: false, value: null });
  });
});

describe("misc", () => {
  it("identidadKey changes with the agent", () => {
    expect(identidadKey("a")).not.toBe(identidadKey("b"));
  });
  it("counts code points, not UTF-16 units", () => {
    expect(descriptionCounter("a😀")).toEqual({ count: 2, over: false });
    expect(descriptionCounter("😀".repeat(1024)).over).toBe(false);
  });
});
