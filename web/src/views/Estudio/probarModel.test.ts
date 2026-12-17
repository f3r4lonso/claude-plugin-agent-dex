import { describe, expect, it } from "vitest";
import { toolsCatalog } from "./herramientasFixtures";
import {
  LIMITS,
  canStart,
  capLabel,
  costLabel,
  effectiveToolsPreview,
  initialForm,
  confirmationKey,
  modelLabel,
  previewModel,
  normalizeLimits,
  shouldCloseOnLeave,
  startError,
  startRequest,
  testUnavailableReason,
  type ProbarForm,
} from "./probarModel";
import { PROBAR, MSG } from "./mensajes";
import { StudioError } from "./studioTypes";
import { ApiError } from "../../api";

const READY: ProbarForm = { prompt: "Hola", budget: "0.25", turns: "5", confirmed: true };

describe("effectiveToolsPreview (mirrors the server rule)", () => {
  const cases: Array<[string, string[] | null, string[]]> = [
    ["no list -> default read-only set", null, ["Read", "Glob", "Grep"]],
    ["empty list -> default read-only set", [], ["Read", "Glob", "Grep"]],
    ["unsafe tools are dropped", ["Bash", "Read"], ["Read"]],
    ["network tool is never allowed", ["WebFetch"], []],
    ["mcp tool is never allowed", ["mcp__x"], []],
    ["case-insensitive and trimmed, catalog spelling wins", [" read "], ["Read"]],
    ["comma-separated entry is split", ["Read,Bash"], ["Read"]],
    ["filtered entries never count", ["Read(./secrets/*)", "Bash(git:*)"], []],
    ["declared order, no duplicates", ["Grep", "Read", "read", "GREP"], ["Grep", "Read"]],
    ["not readonly even with no grants", ["Agent", "Skill"], []],
    ["only blank entries", ["  ", ""], []],
  ];
  for (const [name, tools, expected] of cases) {
    it(name, () => expect(effectiveToolsPreview(toolsCatalog, tools)).toEqual(expected));
  }
  it("does not mutate its input and returns a fresh array for the default", () => {
    const input = [" read "];
    effectiveToolsPreview(toolsCatalog, input);
    expect(input).toEqual([" read "]);
    const a = effectiveToolsPreview(toolsCatalog, null);
    a.push("x");
    expect(effectiveToolsPreview(toolsCatalog, null)).toEqual(["Read", "Glob", "Grep"]);
  });
  it("without a catalog only the three read-only tools can be confirmed", () => {
    expect(effectiveToolsPreview(null, ["Bash", "grep", "Write"])).toEqual(["Grep"]);
    expect(effectiveToolsPreview(null, null)).toEqual(["Read", "Glob", "Grep"]);
  });
});

describe("normalizeLimits", () => {
  it("accepts defaults and strings", () => {
    expect(normalizeLimits({ budget: 0.25, turns: 5 })).toEqual({ ok: true, budget: 0.25, turns: 5, errors: {} });
    expect(normalizeLimits({ budget: " 0,5 ", turns: "10" })).toMatchObject({ ok: true, budget: 0.5, turns: 10 });
    expect(normalizeLimits({ budget: "1.5", turns: "25" })).toMatchObject({ ok: true, budget: 1.5, turns: 25 });
  });
  it("accepts the range edges", () => {
    expect(normalizeLimits({ budget: 0.01, turns: 1 }).ok).toBe(true);
    expect(normalizeLimits({ budget: 5, turns: 25 }).ok).toBe(true);
  });
  it("rejects out of range, without clamping", () => {
    const r = normalizeLimits({ budget: 5.01, turns: 26 });
    expect(r.ok).toBe(false);
    expect(r.budget).toBeNull();
    expect(r.turns).toBeNull();
    expect(r.errors.budget).toBe(PROBAR.budgetInvalid);
    expect(r.errors.turns).toBe(PROBAR.turnsInvalid);
    expect(normalizeLimits({ budget: 0, turns: 0 }).ok).toBe(false);
    expect(normalizeLimits({ budget: -1, turns: -3 }).ok).toBe(false);
  });
  it("rejects NaN, infinity, blanks, nulls and text", () => {
    for (const bad of [Number.NaN, Infinity, "", "  ", "abc", "1e999", null, undefined]) {
      expect(normalizeLimits({ budget: bad, turns: 5 }).ok).toBe(false);
      expect(normalizeLimits({ budget: 1, turns: bad }).ok).toBe(false);
    }
  });
  it("rejects more than two decimals instead of rounding, with its own message", () => {
    for (const bad of ["0.254", "0.256", 0.005, 0.004, "5.004", "1,555"]) {
      const r = normalizeLimits({ budget: bad, turns: 5 });
      expect(r.ok, String(bad)).toBe(false);
      expect(r.budget).toBeNull();
      expect(r.errors.budget).toBe(PROBAR.budgetDecimals);
    }
    expect(PROBAR.budgetDecimals).toBe("El tope admite como máximo dos decimales.");
    for (const good of ["0.25", "1.1", "0.07", 0.29, "2,50", "3.10"]) {
      const r = normalizeLimits({ budget: good, turns: 5 });
      expect(r.ok, String(good)).toBe(true);
      expect(r.budget).toBe(Math.round(Number(String(good).replace(",", ".")) * 100) / 100);
    }
  });
  it("rejects fractional turns", () => {
    expect(normalizeLimits({ budget: 1, turns: 2.5 }).ok).toBe(false);
    expect(normalizeLimits({ budget: 1, turns: "2.5" }).ok).toBe(false);
  });
  it("reports each field on its own", () => {
    const r = normalizeLimits({ budget: 1, turns: 99 });
    expect(r.errors.budget).toBeUndefined();
    expect(r.errors.turns).toBe(PROBAR.turnsInvalid);
  });
});

describe("canStart", () => {
  it("is ok for a complete form", () => expect(canStart(READY)).toEqual({ ok: true }));
  it("needs a prompt (blank counts as empty)", () => {
    expect(canStart({ ...READY, prompt: "   " })).toEqual({ ok: false, reason: PROBAR.needPrompt });
  });
  it("limits the prompt to 4000 characters (code points)", () => {
    expect(canStart({ ...READY, prompt: "a".repeat(LIMITS.promptMax) }).ok).toBe(true);
    expect(canStart({ ...READY, prompt: "a".repeat(LIMITS.promptMax + 1) })).toEqual({ ok: false, reason: PROBAR.promptTooLong });
    expect(canStart({ ...READY, prompt: "\u{1F600}".repeat(LIMITS.promptMax) }).ok).toBe(true);
  });
  it("needs valid limits", () => {
    expect(canStart({ ...READY, budget: "9" })).toEqual({ ok: false, reason: PROBAR.budgetInvalid });
    expect(canStart({ ...READY, turns: "0" })).toEqual({ ok: false, reason: PROBAR.turnsInvalid });
  });
  it("needs the checkbox, checked last", () => {
    expect(canStart({ ...READY, confirmed: false })).toEqual({ ok: false, reason: PROBAR.needConfirm });
    expect(canStart({ ...READY, prompt: "", confirmed: false }).reason).toBe(PROBAR.needPrompt);
  });
  it("is blocked while starting", () => {
    expect(canStart({ ...READY, starting: true })).toEqual({ ok: false, reason: PROBAR.starting });
  });
});

describe("startRequest", () => {
  const draft = {
    frontmatter: {
      name: "revisor",
      description: "d",
      model: null,
      color: "red",
      tools: ["Read", "Bash"],
      skills: ["a"],
    },
    body: "Instrucciones",
  };
  it("builds the exact body with whitelisted keys only", () => {
    expect(startRequest(READY, draft)).toEqual({
      frontmatter: { name: "revisor", description: "d", model: null, tools: ["Read", "Bash"] },
      body: "Instrucciones",
      prompt: "Hola",
      max_budget_usd: 0.25,
      max_turns: 5,
      confirmed: true,
    });
  });
  it("never leaks extra_keys, color or skills even when present", () => {
    const req = startRequest(READY, { ...draft, frontmatter: { ...draft.frontmatter, extra_keys: ["x"] } as never });
    expect(Object.keys(req!.frontmatter).sort()).toEqual(["description", "model", "name", "tools"]);
    expect(Object.keys(req!).sort()).toEqual(["body", "confirmed", "frontmatter", "max_budget_usd", "max_turns", "prompt"]);
  });
  it("is null without the checkbox: confirmed true only when ticked", () => {
    expect(startRequest({ ...READY, confirmed: false }, draft)).toBeNull();
  });
  it("is null for an invalid form", () => {
    expect(startRequest({ ...READY, prompt: "" }, draft)).toBeNull();
    expect(startRequest({ ...READY, budget: "x" }, draft)).toBeNull();
  });
  it("trims the prompt, uses the rounded limits and does not alias the draft tools", () => {
    const req = startRequest({ ...READY, prompt: "  Hola  ", budget: "0.25" }, draft)!;
    expect(req.prompt).toBe("Hola");
    expect(req.max_budget_usd).toBe(0.25);
    expect(req.frontmatter.tools).not.toBe(draft.frontmatter.tools);
  });
  it("sends a missing draft body as an empty string and missing fields as empty/null", () => {
    expect(startRequest(READY, {})).toMatchObject({ frontmatter: { name: "", description: "", model: null, tools: null }, body: "" });
  });
});

describe("labels", () => {
  it("costLabel uses a decimal comma", () => {
    expect(costLabel(0.25)).toBe("0,25 USD");
    expect(costLabel(0)).toBe("0,00 USD");
    expect(costLabel(1.2)).toBe("1,20 USD");
    expect(costLabel(0.0312)).toBe("0,0312 USD");
    expect(costLabel(Number.NaN)).toBe("0,00 USD");
  });
  it("capLabel is always two decimals", () => {
    expect(capLabel(0.25)).toBe("0,25");
    expect(capLabel(5)).toBe("5,00");
    expect(capLabel(0.05)).toBe("0,05");
  });
  it("canStart blocks a cap with too many decimals and says why", () => {
    expect(canStart({ ...READY, budget: "0.254" })).toEqual({ ok: false, reason: PROBAR.budgetDecimals });
  });
  it("modelLabel inherits when the server would not use the model", () => {
    expect(modelLabel("inherit")).toBe(MSG.modelInherit);
    expect(modelLabel("Opus")).toBe(MSG.modelInherit);
    expect(modelLabel("sonnet[1m]")).toBe(MSG.modelInherit);
    expect(modelLabel(" opus ")).toBe("opus");
  });
  it("modelLabel inherits when empty", () => {
    expect(modelLabel(null)).toBe(MSG.modelInherit);
    expect(modelLabel("  ")).toBe(MSG.modelInherit);
    expect(modelLabel("sonnet")).toBe("sonnet");
  });
});

// Expected values come from running api/src/agent_dex/sessions.py's rule (Session._options / effective_model:
// strip(), then haiku|sonnet|opus or a "claude-" prefix) over these inputs with Python's str.strip.
const PYTHON_MODEL_TABLE: Array<[string, string | null]> = [["haiku", "haiku"], ["sonnet", "sonnet"], ["opus", "opus"], ["claude-opus-4-1", "claude-opus-4-1"], ["claude-", "claude-"], [" opus ", "opus"], ["\topus\n", "opus"], ["inherit", null], ["Opus", null], ["OPUS", null], ["sonnet[1m]", null], ["", null], ["   ", null], ["claude", null], ["Claude-opus", null], ["claude-opus-4-1 ", "claude-opus-4-1"], ["\u00a0haiku\u00a0", "haiku"], ["\u3000sonnet\u3000", "sonnet"], ["\ufeffopus", null], ["\u001fopus\u001f", "opus"], ["\u0085haiku", "haiku"], ["opus,sonnet", null], ["haikuu", null], ["sonnet\u200b", null]];

describe("previewModel (mirrors the server rule)", () => {
  for (const [input, expected] of PYTHON_MODEL_TABLE) {
    it(`${JSON.stringify(input)} -> ${JSON.stringify(expected)}`, () => expect(previewModel(input)).toBe(expected));
  }
  it("null and undefined use the session default", () => {
    expect(previewModel(null)).toBeNull();
    expect(previewModel(undefined)).toBeNull();
  });
  it("has at least fifteen cross-checked cases", () => expect(PYTHON_MODEL_TABLE.length).toBeGreaterThanOrEqual(15));
});

describe("confirmationKey", () => {
  const form = { budget: "0.25", turns: "5" };
  const d = (model: string | null, tools: string[] | null) => ({ frontmatter: { model, tools }, body: "x" });
  const key = (f = form, draft: ReturnType<typeof d> | null = d(null, null)) => confirmationKey(f, draft, toolsCatalog);
  it("is stable for the same inputs and ignores everything else", () => {
    expect(key()).toBe(key());
    expect(confirmationKey(form, { frontmatter: { model: null, tools: null, name: "otro" }, body: "otro" }, toolsCatalog)).toBe(key());
  });
  it("changes with the shown model, the effective tools, the cap and the turns", () => {
    const base = key();
    expect(key(form, d("opus", null))).not.toBe(base);
    expect(key(form, d(null, ["Read"]))).not.toBe(base);
    expect(key({ ...form, budget: "1" })).not.toBe(base);
    expect(key({ ...form, turns: "6" })).not.toBe(base);
  });
  it("does not change when the draft changes in a way the card does not show", () => {
    expect(key(form, d("inherit", null))).toBe(key(form, d("Opus", null)));
    expect(key(form, d(null, ["Read", "Bash"]))).toBe(key(form, d(null, ["Read"])));
    expect(key(form, d(null, null))).toBe(key(form, d(null, [])));
  });
  it("handles a missing draft", () => expect(typeof key(form, null)).toBe("string"));
});

describe("shouldCloseOnLeave", () => {
  it("only a running test with a session is closed", () => {
    expect(shouldCloseOnLeave({ phase: "running", sessionId: "s1" })).toBe(true);
    expect(shouldCloseOnLeave({ phase: "running", sessionId: null })).toBe(false);
    for (const phase of ["idle", "confirming", "starting", "closed", "error"]) {
      expect(shouldCloseOnLeave({ phase, sessionId: "s1" })).toBe(false);
    }
  });
});

describe("startError", () => {
  it("maps 400 confirmation_required", () => {
    const e = new StudioError(400, "confirmation_required", "Confirma el coste antes de probar.");
    expect(startError(e)).toEqual({ message: "Confirma el coste antes de probar.", hint: null });
  });
  it("shows the server message for 422 without paths", () => {
    const e = new StudioError(422, "invalid", "El nombre del agente no es válido en C:\\Users\\x\\a.md", { errors: ["otro"] });
    const r = startError(e);
    expect(r.message).toContain("El nombre del agente no es válido");
    expect(r.message).not.toContain("C:\\");
    expect(r.hint).toBeNull();
  });
  it("falls back to the first error, then to the generic text, for 422 without message", () => {
    expect(startError(new StudioError(422, "invalid", "", { errors: ["Falta el nombre."] })).message).toBe("Falta el nombre.");
    expect(startError(new StudioError(422, "invalid", "")).message).toMatch(/no son válidos/);
  });
  it("maps 404", () => {
    expect(startError(new StudioError(404, "not_found", "x")).message).toMatch(/No se encontró el agente/);
  });
  it("maps 429 too_many_tests with a hint", () => {
    const e = new StudioError(429, "too_many_tests", "Ya hay pruebas en curso. Espera a que terminen o ciérralas.");
    expect(startError(e)).toEqual({ message: "Ya hay pruebas en curso. Espera a que terminen o ciérralas.", hint: PROBAR.tooManyHint });
    expect(startError(new StudioError(429, "too_many_tests", "")).message).toBe(PROBAR.tooManyMessage);
  });
  it("maps network and unknown failures through describeError", () => {
    expect(startError(new TypeError("Failed to fetch"))).toEqual({ message: MSG.network, hint: null });
    expect(startError(new ApiError(500, "Error 500")).message).toMatch(/servidor/);
    expect(startError("boom")).toEqual({ message: MSG.genericError, hint: null });
  });
});

describe("testUnavailableReason", () => {
  it("explains the four blocked phases", () => {
    expect(testUnavailableReason("cargando")).toBe(PROBAR.unavailableLoading);
    expect(testUnavailableReason("error")).toBe(PROBAR.unavailableError);
    expect(testUnavailableReason("conflicto")).toBe(PROBAR.unavailableConflict);
    expect(testUnavailableReason("guardando")).toBe(PROBAR.unavailableSaving);
  });
  it("allows the usable phases", () => {
    for (const p of ["listo", "solo-lectura", "bloqueado"] as const) expect(testUnavailableReason(p)).toBeNull();
  });
});

describe("initialForm", () => {
  it("starts with the defaults and an unticked checkbox", () => {
    expect(initialForm()).toEqual({ prompt: "", budget: "0.25", turns: "5", confirmed: false });
  });
});
