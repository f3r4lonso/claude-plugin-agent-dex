import { describe, expect, it, vi } from "vitest";
import {
  canSave,
  currentValidation,
  changeCount,
  changedFields,
  draftForRequest,
  hasRescued,
  initialState,
  isDirty,
  isReadOnly,
  loadAgent,
  loadNewAfterConflict,
  reduce as realReduce,
  runSave,
  runValidate,
  shouldWarnOnLeave,
  statusLabel,
  type EditorAction,
  type EditorState,
} from "./estudioState";
import { MSG, describeError, unsavedChanges } from "./mensajes";
import { StudioError, type AgentDocOut, type Risk, type SaveRequest, type ValidateOut } from "./studioTypes";

function doc(over: Partial<AgentDocOut> = {}): AgentDocOut {
  return {
    id: "user:demo",
    scope: "user",
    editable: true,
    read_only_reason: null,
    display_path: "~/.claude/agents/demo.md",
    hash: "h1",
    mtime: 1,
    frontmatter: {
      name: "demo",
      description: "A demo agent",
      model: "sonnet",
      color: "blue",
      tools: ["Read", "Grep"],
      skills: ["a", "b"],
      extra_keys: [],
    },
    body: "Line one\nLine two\n",
    sections: [],
    managed_blocks: {},
    warnings: [],
    ...over,
  };
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as object)) deepFreeze(v);
  }
  return value;
}

type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** Test action: async outcomes may omit `generation` (filled from the state's requestId). */
type TestAction = DistOmit<EditorAction, "generation"> & { generation?: number };
const SAVE_OUTCOMES = ["save/ok", "save/risks", "save/conflict", "save/locked", "save/backup-failed", "save/invalid", "save/error"];
const OUTCOMES = ["save/start", ...SAVE_OUTCOMES, "validate/ok", "validate/error", "conflict/load-new", "conflict/load-new-error"];

/** Wraps the real reducer: a legacy-style save outcome gets the current generation and an in-flight save. */
function reduce(s: EditorState, a: TestAction): EditorState {
  if (!OUTCOMES.includes(a.type) || a.generation !== undefined) return realReduce(s, a as EditorAction);
  let state = s;
  if (SAVE_OUTCOMES.includes(a.type) && state.saving === null) state = realReduce(state, { type: "save/start", generation: state.requestId ?? -1 });
  return realReduce(state, { ...a, generation: state.requestId ?? -1 } as EditorAction);
}

function run(actions: TestAction[], from: EditorState = initialState()): EditorState {
  return actions.reduce((s, a) => reduce(s, a), from);
}

const loaded = (d = doc()) =>
  run([{ type: "load/start", agentId: d.id, requestId: 1 }, { type: "load/ok", doc: d, requestId: 1 }]);
const risk: Risk = { id: "r1", text: "Gives shell access", level: "high" };

describe("load", () => {
  it("starts in cargando with the agent id", () => {
    const s = reduce(initialState(), { type: "load/start", agentId: "user:demo", requestId: 1 });
    expect(s.phase).toBe("cargando");
    expect(s.agentId).toBe("user:demo");
    expect(s.requestId).toBe(1);
    expect(s.draft).toBeNull();
  });

  it("load/ok builds a clean draft and the base hash", () => {
    const s = loaded();
    expect(s.phase).toBe("listo");
    expect(s.baseHash).toBe("h1");
    expect(s.draft).toEqual(s.original);
    expect(s.draft?.frontmatter).toEqual({
      name: "demo",
      description: "A demo agent",
      model: "sonnet",
      color: "blue",
      tools: ["Read", "Grep"],
      skills: ["a", "b"],
    });
    expect(s.draft?.body).toBe("Line one\nLine two\n");
    expect(isDirty(s)).toBe(false);
    expect(changeCount(s)).toBe(0);
  });

  it("load/ok on a non-editable doc is solo-lectura with the reason", () => {
    const s = loaded(doc({ editable: false, read_only_reason: MSG.readOnlyPlugin }));
    expect(s.phase).toBe("solo-lectura");
    expect(s.message).toBe(MSG.readOnlyPlugin);
    expect(isReadOnly(s)).toBe(true);
  });

  it("load/error goes to error with a Spanish text", () => {
    const err = new StudioError(404, "not_found", "x");
    const s = run([{ type: "load/start", agentId: "z", requestId: 1 }, { type: "load/error", error: err, requestId: 1 }]);
    expect(s.phase).toBe("error");
    expect(s.message).toBe(describeError(err));
    expect(s.draft).toBeNull();
  });
});

describe("edits", () => {
  it("each edit changes only its key", () => {
    const base = loaded();
    const name = reduce(base, { type: "edit/field", key: "name", value: "other" });
    expect(changedFields(name)).toEqual(["name"]);
    const desc = reduce(base, { type: "edit/field", key: "description", value: "d" });
    expect(changedFields(desc)).toEqual(["description"]);
    const model = reduce(base, { type: "edit/field", key: "model", value: null });
    expect(changedFields(model)).toEqual(["model"]);
    const color = reduce(base, { type: "edit/field", key: "color", value: "red" });
    expect(changedFields(color)).toEqual(["color"]);
    expect(changedFields(reduce(base, { type: "edit/tools", tools: ["Read"] }))).toEqual(["tools"]);
    expect(changedFields(reduce(base, { type: "edit/skills", skills: ["a"] }))).toEqual(["skills"]);
    expect(changedFields(reduce(base, { type: "edit/body", body: "new" }))).toEqual(["body"]);
    expect(name.draft?.frontmatter?.description).toBe("A demo agent");
  });

  it("edits are ignored in solo-lectura, cargando, guardando and error", () => {
    const ro = loaded(doc({ editable: false }));
    expect(reduce(ro, { type: "edit/body", body: "x" })).toBe(ro);
    const loading = reduce(initialState(), { type: "load/start", agentId: "a", requestId: 1 });
    expect(reduce(loading, { type: "edit/body", body: "x" })).toBe(loading);
    const saving = reduce(run([{ type: "edit/body", body: "y" }], loaded()), { type: "save/start" });
    expect(reduce(saving, { type: "edit/field", key: "name", value: "q" })).toBe(saving);
    const err = run([{ type: "load/start", agentId: "a", requestId: 1 }, { type: "load/error", error: new Error("x"), requestId: 1 }]);
    expect(err.phase).toBe("error");
    expect(reduce(err, { type: "edit/tools", tools: [] })).toBe(err);
  });

  it("an edit drops stale pending risks", () => {
    const s = run(
      [{ type: "edit/tools", tools: ["Bash"] }, { type: "save/risks", risks: [risk] }, { type: "edit/body", body: "z" }],
      loaded(),
    );
    expect(s.pendingRisks).toBeNull();
  });
});

describe("changedFields", () => {
  it("compares tools null vs [] vs list strictly", () => {
    const inheritAll = loaded(doc({ frontmatter: { ...doc().frontmatter, tools: null } }));
    expect(changedFields(reduce(inheritAll, { type: "edit/tools", tools: [] }))).toEqual(["tools"]);
    expect(changedFields(reduce(inheritAll, { type: "edit/tools", tools: null }))).toEqual([]);
    const list = loaded();
    expect(changedFields(reduce(list, { type: "edit/tools", tools: null }))).toEqual(["tools"]);
    expect(changedFields(reduce(list, { type: "edit/tools", tools: ["Read", "Grep"] }))).toEqual([]);
    const empty = loaded(doc({ frontmatter: { ...doc().frontmatter, tools: [] } }));
    expect(changedFields(reduce(empty, { type: "edit/tools", tools: null }))).toEqual(["tools"]);
  });

  it("skills reorder counts as a change", () => {
    expect(changedFields(reduce(loaded(), { type: "edit/skills", skills: ["b", "a"] }))).toEqual(["skills"]);
  });

  it("body compares CRLF as LF", () => {
    const s = reduce(loaded(), { type: "edit/body", body: "Line one\r\nLine two\r\n" });
    expect(changedFields(s)).toEqual([]);
    expect(isDirty(s)).toBe(false);
  });

  it("changeCount counts changed fields", () => {
    const s = run(
      [
        { type: "edit/field", key: "name", value: "n" },
        { type: "edit/body", body: "b" },
      ],
      loaded(),
    );
    expect(changeCount(s)).toBe(2);
    expect(isDirty(s)).toBe(true);
  });
});

describe("discard", () => {
  it("restores the original and clears validation, risks and message", () => {
    const v: ValidateOut = { ok: false, errors: ["bad"], warnings: [], rendered_file: "f" };
    const e = run([{ type: "edit/body", body: "changed" }], loaded());
    const s = run(
      [
        { type: "validate/ok", result: v, version: e.draftVersion },
        { type: "save/risks", risks: [risk] },
        { type: "validate/error", error: new Error("x"), version: e.draftVersion },
        { type: "discard" },
      ],
      e,
    );
    expect(s.draft).toEqual(s.original);
    expect(s.validation).toBeNull();
    expect(s.pendingRisks).toBeNull();
    expect(s.message).toBeNull();
    expect(isDirty(s)).toBe(false);
  });

  it("does not clear conflict or external", () => {
    const s = run(
      [
        { type: "edit/body", body: "c" },
        { type: "external/changed", currentHash: "h2" },
        { type: "save/conflict", currentHash: "h2" },
        { type: "discard" },
      ],
      loaded(),
    );
    expect(s.conflict).toEqual({ currentHash: "h2" });
    expect(s.external).toEqual({ currentHash: "h2" });
  });
});

describe("validation and canSave", () => {
  const dirty = () => run([{ type: "edit/body", body: "x" }], loaded());

  it("blocks saving an empty tools list, allows null and non-empty lists", () => {
    const withTools = (tools: string[] | null) => reduce(loaded(), { type: "edit/tools", tools });
    expect(canSave(withTools([]))).toEqual({ ok: false, reason: MSG.saveDisabledToolsEmpty });
    expect(MSG.saveDisabledToolsEmpty).toBe('Marca al menos una herramienta o elige "Todas".');
    expect(canSave(withTools(["Read"]))).toEqual({ ok: true });
    expect(canSave(reduce(loaded(doc({ frontmatter: { ...doc().frontmatter, tools: ["Read"] } })), { type: "edit/tools", tools: null }))).toEqual({ ok: true });
  });

  it("is ok with changes and no errors", () => {
    expect(canSave(dirty())).toEqual({ ok: true });
  });

  it("blocks without changes", () => {
    expect(canSave(loaded())).toEqual({ ok: false, reason: MSG.saveDisabledNoChanges });
  });

  it("blocks with validation errors", () => {
    const v: ValidateOut = { ok: false, errors: ["name"], warnings: ["w"], rendered_file: "r" };
    const d = dirty();
    const s = reduce(d, { type: "validate/ok", result: v, version: d.draftVersion });
    expect(s.validation).toEqual({ errors: ["name"], warnings: ["w"], renderedFile: "r", forVersion: d.draftVersion });
    expect(canSave(s)).toEqual({ ok: false, reason: MSG.saveDisabledInvalid });
  });

  it("warnings alone do not block", () => {
    const v: ValidateOut = { ok: true, errors: [], warnings: ["w"], rendered_file: "r" };
    const d = dirty();
    expect(canSave(reduce(d, { type: "validate/ok", result: v, version: d.draftVersion })).ok).toBe(true);
  });

  it("blocks when name or description is missing", () => {
    const noName = run([{ type: "edit/field", key: "name", value: "  " }], loaded());
    expect(canSave(noName)).toEqual({ ok: false, reason: MSG.saveDisabledMissingName });
    const noDesc = run([{ type: "edit/field", key: "description", value: "" }], loaded());
    expect(canSave(noDesc)).toEqual({ ok: false, reason: MSG.saveDisabledMissingDescription });
  });

  it("blocks read-only, saving, locked and conflict", () => {
    const ro = loaded(doc({ editable: false }));
    expect(canSave(ro).reason).toBe(MSG.saveDisabledReadOnly);
    expect(canSave(reduce(dirty(), { type: "save/start" })).reason).toBe(MSG.saveDisabledSaving);
    expect(canSave(reduce(dirty(), { type: "save/locked" })).reason).toBe(MSG.saveDisabledLocked);
    expect(canSave(reduce(dirty(), { type: "save/conflict", currentHash: "h2" })).reason).toBe(
      MSG.saveDisabledConflict,
    );
  });

  it("blocks while loading or in error", () => {
    expect(canSave(initialState()).ok).toBe(false);
  });

  it("validate/error is non fatal and keeps the draft", () => {
    const err = new StudioError(500, "internal", "x");
    const d = dirty();
    const s = reduce(d, { type: "validate/error", error: err, version: d.draftVersion });
    expect(s.phase).toBe("listo");
    expect(s.message).toBe(describeError(err));
    expect(isDirty(s)).toBe(true);
  });
});

describe("save transitions", () => {
  const dirty = () => run([{ type: "edit/body", body: "x" }, { type: "save/start" }], loaded());

  it("save/start sets guardando", () => {
    expect(dirty().phase).toBe("guardando");
  });

  it("save/ok makes the draft the new clean baseline", () => {
    const s = reduce(
      run([{ type: "save/risks", risks: [risk] }, { type: "save/start" }], dirty()),
      { type: "save/ok", result: { hash: "h9", version_id: "v1", agent_id: "user:renamed" }, at: 123 },
    );
    expect(s.phase).toBe("listo");
    expect(s.baseHash).toBe("h9");
    expect(s.agentId).toBe("user:renamed");
    expect(s.original).toEqual(s.draft);
    expect(isDirty(s)).toBe(false);
    expect(s.pendingRisks).toBeNull();
    expect(s.conflict).toBeNull();
    expect(s.message).toBeNull();
    expect(s.lastSaved).toEqual({ hash: "h9", versionId: "v1", agentId: "user:renamed" });
    expect(s.savedAt).toBe(123);
  });

  it("save/risks keeps the draft and exposes the risks", () => {
    const before = dirty();
    const s = reduce(before, { type: "save/risks", risks: [risk] });
    expect(s.phase).toBe("listo");
    expect(s.pendingRisks).toEqual([risk]);
    expect(s.draft).toEqual(before.draft);
  });

  it("save/conflict keeps the draft in conflicto", () => {
    const before = dirty();
    const s = reduce(before, { type: "save/conflict", currentHash: "h2", currentFile: "file" });
    expect(s.phase).toBe("conflicto");
    expect(s.conflict).toEqual({ currentHash: "h2", currentFile: "file" });
    expect(s.draft).toEqual(before.draft);
    expect(isDirty(s)).toBe(true);
  });

  it("save/locked, retry-locked", () => {
    const locked = reduce(dirty(), { type: "save/locked" });
    expect(locked.phase).toBe("bloqueado");
    expect(locked.message).toBe(MSG.fileLocked);
    expect(isDirty(locked)).toBe(true);
    const retry = reduce(locked, { type: "retry-locked" });
    expect(retry.phase).toBe("listo");
    expect(reduce(loaded(), { type: "retry-locked" }).phase).toBe("listo");
  });

  it("save/backup-failed returns to listo with the copy-failed message", () => {
    const s = reduce(dirty(), { type: "save/backup-failed" });
    expect(s.phase).toBe("listo");
    expect(s.message).toBe(MSG.backupFailed);
    expect(isDirty(s)).toBe(true);
  });

  it("save/invalid shows server errors", () => {
    const s = reduce(dirty(), { type: "save/invalid", errors: ["bad name"] });
    expect(s.phase).toBe("listo");
    expect(s.validation?.errors).toEqual(["bad name"]);
    expect(canSave(s).reason).toBe(MSG.saveDisabledInvalid);
  });

  it("save/error uses describeError", () => {
    const err = new TypeError("fetch failed");
    const s = reduce(dirty(), { type: "save/error", error: err });
    expect(s.phase).toBe("listo");
    expect(s.message).toBe(MSG.network);
    expect(isDirty(s)).toBe(true);
  });
});

describe("conflict resolution", () => {
  const conflicted = () =>
    run(
      [
        { type: "edit/body", body: "mine" },
        { type: "edit/field", key: "name", value: "mine-name" },
        { type: "save/conflict", currentHash: "h2", currentFile: "new file" },
      ],
      loaded(),
    );

  it("load-new rescues the draft and rebuilds clean", () => {
    const before = conflicted();
    const newDoc = doc({ hash: "h2", body: "theirs" });
    const s = reduce(before, { type: "conflict/load-new", doc: newDoc });
    expect(s.rescuedDrafts).toEqual([before.draft]);
    expect(hasRescued(s)).toBe(true);
    expect(s.draft?.body).toBe("theirs");
    expect(s.baseHash).toBe("h2");
    expect(s.conflict).toBeNull();
    expect(s.phase).toBe("listo");
    expect(isDirty(s)).toBe(false);
    expect(hasRescued(reduce(s, { type: "conflict/dismiss-rescued" }))).toBe(false);
  });

  it("keep-mine rebases the base hash and keeps the draft", () => {
    const before = conflicted();
    const s = reduce(before, { type: "conflict/keep-mine" });
    expect(s.baseHash).toBe("h2");
    expect(s.conflict).toBeNull();
    expect(s.phase).toBe("listo");
    expect(s.draft).toEqual(before.draft);
    expect(isDirty(s)).toBe(true);
  });

  it("keep-mine without a conflict is a no-op", () => {
    const s = loaded();
    expect(reduce(s, { type: "conflict/keep-mine" })).toBe(s);
  });
});

describe("external changes", () => {
  it("sets a banner and never touches the draft", () => {
    const before = run([{ type: "edit/body", body: "mine" }], loaded());
    const s = reduce(before, { type: "external/changed", currentHash: "h5" });
    expect(s.external).toEqual({ currentHash: "h5" });
    expect(s.draft).toEqual(before.draft);
    expect(statusLabel(s)).toBe(MSG.statusExternal);
    expect(reduce(s, { type: "external/dismiss" }).external).toBeNull();
  });

  it("is ignored when the hash equals the base hash", () => {
    const s = loaded();
    expect(reduce(s, { type: "external/changed", currentHash: "h1" })).toBe(s);
  });
});

describe("message and labels", () => {
  it("message/clear clears the message", () => {
    const l = loaded();
    const s = reduce(run([{ type: "validate/error", error: new Error("x"), version: l.draftVersion }], l), { type: "message/clear" });
    expect(s.message).toBeNull();
    expect(run([{ type: "validate/error", error: new Error("x"), version: l.draftVersion }], l).message).not.toBeNull();
    expect(s.message).toBeNull();
  });

  it("statusLabel covers the phases", () => {
    expect(statusLabel(initialState())).toBe(MSG.loading);
    expect(statusLabel(loaded())).toBe(MSG.statusClean);
    expect(statusLabel(loaded(doc({ editable: false })))).toBe(MSG.statusReadOnly);
    const two = run([{ type: "edit/body", body: "1" }, { type: "edit/field", key: "color", value: "red" }], loaded());
    expect(statusLabel(two)).toBe(unsavedChanges(2));
    expect(statusLabel(two)).toBe("2 cambios sin guardar");
    expect(statusLabel(reduce(two, { type: "save/start" }))).toBe(MSG.statusSaving);
    expect(statusLabel(reduce(two, { type: "save/conflict", currentHash: "h2" }))).toBe(MSG.statusConflict);
    expect(statusLabel(reduce(two, { type: "save/locked" }))).toBe(MSG.statusLocked);
  });

  it("shouldWarnOnLeave when dirty and not saving", () => {
    const dirty = run([{ type: "edit/body", body: "1" }], loaded());
    expect(shouldWarnOnLeave(loaded())).toBe(false);
    expect(shouldWarnOnLeave(dirty)).toBe(true);
    expect(shouldWarnOnLeave(reduce(dirty, { type: "save/start" }))).toBe(false);
  });

  it("draftForRequest sends the full whitelisted draft", () => {
    const s = run([{ type: "edit/body", body: "1" }], loaded());
    const req = draftForRequest(s);
    expect(req?.frontmatter).toEqual(s.draft?.frontmatter);
    expect(req?.body).toBe("1");
    expect(Object.keys(req?.frontmatter ?? {}).sort()).toEqual(
      ["color", "description", "model", "name", "skills", "tools"],
    );
    expect(draftForRequest(initialState())).toBeNull();
  });
});

describe("purity", () => {
  it("reduce never mutates its input", () => {
    const actions: TestAction[] = [
      { type: "edit/field", key: "name", value: "n" },
      { type: "edit/tools", tools: ["x"] },
      { type: "edit/skills", skills: ["z"] },
      { type: "edit/body", body: "b" },
      { type: "validate/ok", result: { ok: true, errors: [], warnings: [], rendered_file: "r" }, version: 0 },
      { type: "validate/error", error: new Error("x"), version: 0 },
      { type: "discard" },
      { type: "save/start", draft: { body: "sent" }, version: 3 },
      { type: "save/ok", result: { hash: "h", version_id: "v", agent_id: "a" }, at: 1 },
      { type: "save/risks", risks: [risk] },
      { type: "save/conflict", currentHash: "h2", currentFile: "f" },
      { type: "save/locked" },
      { type: "save/backup-failed" },
      { type: "save/invalid", errors: ["e"] },
      { type: "save/error", error: new Error("x") },
      { type: "conflict/load-new", doc: doc({ hash: "h3" }) },
      { type: "conflict/keep-mine" },
      { type: "conflict/dismiss-rescued" },
      { type: "external/changed", currentHash: "h4" },
      { type: "external/dismiss" },
      { type: "retry-locked" },
      { type: "message/clear" },
      { type: "load/ok", doc: doc(), requestId: 1 },
      { type: "load/error", error: new Error("x"), requestId: 1 },
      { type: "load/start", agentId: "q", requestId: 2 },
    ];
    let s = deepFreeze(run([{ type: "edit/body", body: "seed" }, { type: "save/conflict", currentHash: "h2" }], loaded()));
    for (const a of actions) {
      s = deepFreeze(reduce(s, a));
    }
    expect(s.phase).toBe("cargando");
    expect(s.requestId).toBe(2);
  });
});

describe("orchestration", () => {
  function setup(saveImpl: (id: string, req: unknown) => Promise<unknown>) {
    const actions: EditorAction[] = [];
    const dispatch = (a: EditorAction) => actions.push(a);
    const saveAgent = vi.fn(saveImpl);
    const deps = {
      saveAgent: saveAgent as never,
      validateDraft: vi.fn() as never,
      getAgent: vi.fn() as never,
      now: () => 777,
    };
    const state = run([{ type: "edit/body", body: "edited" }, { type: "save/risks", risks: [risk] }], loaded());
    return { actions, dispatch, saveAgent, deps, state };
  }
  const types = (a: EditorAction[]) => a.map((x) => x.type);

  it("success: save/start then save/ok, sending base hash, full draft and risks", async () => {
    const t = setup(async () => ({ hash: "h9", version_id: "v1", agent_id: "user:demo" }));
    await runSave(t.dispatch, t.deps, () => t.state, ["r1"], "demo");
    expect(types(t.actions)).toEqual(["save/start", "save/ok"]);
    expect(t.actions[1]).toMatchObject({ result: { hash: "h9" }, at: 777, generation: 1 });
    expect(t.actions[0]).toEqual({ type: "save/start", draft: draftForRequest(t.state), version: t.state.draftVersion, generation: 1 });
    expect(t.saveAgent).toHaveBeenCalledTimes(1);
    const [id, req] = t.saveAgent.mock.calls[0]!;
    expect(id).toBe("user:demo");
    expect(req).toEqual({
      base_hash: "h1",
      frontmatter: t.state.draft?.frontmatter,
      body: "edited",
      confirmed_risks: ["r1"],
      typed_name: "demo",
    });
  });

  it("omits typed_name when not given", async () => {
    const t = setup(async () => ({ hash: "h9", version_id: "v1", agent_id: "user:demo" }));
    await runSave(t.dispatch, t.deps, () => t.state, []);
    expect(t.saveAgent.mock.calls[0]![1]).not.toHaveProperty("typed_name");
  });

  it("428 maps to save/risks", async () => {
    const t = setup(async () => {
      throw new StudioError(428, "confirmation_required", "m", { risks: [risk] });
    });
    await runSave(t.dispatch, t.deps, () => t.state, []);
    expect(t.actions[1]).toEqual({ type: "save/risks", risks: [risk], generation: 1 });
  });

  it("409 maps to save/conflict with currentFile", async () => {
    const t = setup(async () => {
      throw new StudioError(409, "conflict", "m", { current_hash: "h2", current_file: "text" });
    });
    await runSave(t.dispatch, t.deps, () => t.state, []);
    expect(t.actions[1]).toEqual({ type: "save/conflict", currentHash: "h2", currentFile: "text", generation: 1 });
  });

  it("409 without a hash falls back to save/error", async () => {
    const t = setup(async () => {
      throw new StudioError(409, "conflict", "m", {});
    });
    await runSave(t.dispatch, t.deps, () => t.state, []);
    expect(t.actions[1]!.type).toBe("save/error");
  });

  it("423 maps to save/locked", async () => {
    const t = setup(async () => {
      throw new StudioError(423, "locked", "m");
    });
    await runSave(t.dispatch, t.deps, () => t.state, []);
    expect(types(t.actions)).toEqual(["save/start", "save/locked"]);
  });

  it("backup failure maps to save/backup-failed", async () => {
    const t = setup(async () => {
      throw new StudioError(500, "backup_failed", "m");
    });
    await runSave(t.dispatch, t.deps, () => t.state, []);
    expect(types(t.actions)).toEqual(["save/start", "save/backup-failed"]);
  });

  it("422 maps to save/invalid with the server errors", async () => {
    const t = setup(async () => {
      throw new StudioError(422, "invalid", "m", { errors: ["e1", "e2"] });
    });
    await runSave(t.dispatch, t.deps, () => t.state, []);
    expect(t.actions[1]).toEqual({ type: "save/invalid", errors: ["e1", "e2"], generation: 1 });
  });

  it("a network error maps to save/error", async () => {
    const err = new TypeError("fetch failed");
    const t = setup(async () => {
      throw err;
    });
    await runSave(t.dispatch, t.deps, () => t.state, []);
    expect(t.actions[1]).toEqual({ type: "save/error", error: err, generation: 1 });
  });

  it("does nothing when canSave is false", async () => {
    const t = setup(async () => ({}));
    await runSave(t.dispatch, t.deps, () => loaded(), []);
    expect(t.actions).toEqual([]);
    expect(t.saveAgent).not.toHaveBeenCalled();
  });

  it("loadAgent success and error carry a request id", async () => {
    const actions: EditorAction[] = [];
    const d = doc();
    await loadAgent((a) => actions.push(a), { getAgent: async () => d } as never, "user:demo", () => initialState());
    expect(actions).toMatchObject([{ type: "load/start", agentId: "user:demo" }, { type: "load/ok", doc: d }]);
    const rid = (actions[0] as { requestId: number }).requestId;
    expect(typeof rid).toBe("number");
    expect((actions[1] as { requestId: number }).requestId).toBe(rid);
    const err = new StudioError(404, "not_found", "m");
    const bad: EditorAction[] = [];
    await loadAgent((a) => bad.push(a), { getAgent: async () => Promise.reject(err) } as never, "x", () => initialState());
    expect(bad).toMatchObject([{ type: "load/start", agentId: "x" }, { type: "load/error", error: err }]);
    expect((bad[1] as { requestId: number }).requestId).toBe((bad[0] as { requestId: number }).requestId);
    expect((bad[0] as { requestId: number }).requestId).toBeGreaterThan(rid);
  });

  it("loadNewAfterConflict dispatches load-new, or a non fatal error", async () => {
    const d = doc({ hash: "h2" });
    const ok: EditorAction[] = [];
    const st = run([{ type: "edit/body", body: "x" }, { type: "save/conflict", currentHash: "h2" }], loaded());
    await loadNewAfterConflict((a) => ok.push(a), { getAgent: async () => d } as never, "user:demo", () => st);
    expect(ok).toEqual([{ type: "conflict/load-new", doc: d, generation: st.requestId }]);
    const err = new TypeError("x");
    const bad: EditorAction[] = [];
    await loadNewAfterConflict((a) => bad.push(a), { getAgent: async () => Promise.reject(err) } as never, "user:demo", () => st);
    expect(bad).toEqual([{ type: "conflict/load-new-error", error: err, generation: st.requestId }]);
  });

  it("runValidate dispatches validate/ok or validate/error with the draft", async () => {
    const result: ValidateOut = { ok: true, errors: [], warnings: [], rendered_file: "r" };
    const state = run([{ type: "edit/body", body: "e" }], loaded());
    const validateDraft = vi.fn(async () => result);
    const actions: EditorAction[] = [];
    await runValidate((a) => actions.push(a), { validateDraft } as never, () => state);
    expect(actions).toEqual([{ type: "validate/ok", result, version: state.draftVersion, generation: 1 }]);
    expect(validateDraft).toHaveBeenCalledWith("user:demo", draftForRequest(state));
    const err = new Error("x");
    const bad: EditorAction[] = [];
    await runValidate((a) => bad.push(a), { validateDraft: async () => Promise.reject(err) } as never, () => state);
    expect(bad).toEqual([{ type: "validate/error", error: err, version: state.draftVersion, generation: 1 }]);
  });
});

// ---------- fix round 1 ----------

function live(initial: EditorState) {
  let state = initial;
  return {
    get: () => state,
    dispatch: (a: EditorAction) => {
      state = reduce(state, a);
    },
  };
}
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("fix 1: save/ok only cleans what was sent", () => {
  it("an edit made after the request snapshot stays dirty", async () => {
    const stale = run([{ type: "edit/body", body: "B" }], loaded());
    const store = live(reduce(stale, { type: "edit/body", body: "A" }));
    const sent: unknown[] = [];
    const deps = {
      saveAgent: async (_id: string, req: unknown) => {
        sent.push(req);
        return { hash: "h9", version_id: "v", agent_id: "user:demo" };
      },
    };
    // The getter returns the stale snapshot when the helper captures, and the live state afterwards.
    const reads = [stale];
    await runSave(store.dispatch, deps, () => reads.shift() ?? store.get(), []);
    expect((sent[0] as { body: string }).body).toBe("B");
    const s = store.get();
    expect(s.original?.body).toBe("B");
    expect(s.draft?.body).toBe("A");
    expect(changedFields(s)).toEqual(["body"]);
    expect(isDirty(s)).toBe(true);
    expect(s.baseHash).toBe("h9");
  });

  it("reducer: an edit slipping in during saving keeps the live draft and the sent baseline", () => {
    const sentDraft = { frontmatter: { ...loaded().draft!.frontmatter }, body: "sent" };
    let s = run([{ type: "edit/body", body: "live" }], loaded());
    s = reduce(s, { type: "save/start", draft: sentDraft, version: s.draftVersion });
    expect(s.saving?.draft).toEqual(sentDraft);
    s = reduce(s, { type: "save/ok", result: { hash: "h9", version_id: "v", agent_id: "user:demo" } });
    expect(s.original?.body).toBe("sent");
    expect(s.draft?.body).toBe("live");
    expect(s.saving).toBeNull();
  });
});

describe("fix 2: stale loads", () => {
  it("two loads out of order: the latest one wins", async () => {
    const store = live(initialState());
    const a = deferred<AgentDocOut>();
    const b = deferred<AgentDocOut>();
    const getAgent = (id: string) => (id === "user:a" ? a.promise : b.promise);
    const pa = loadAgent(store.dispatch, { getAgent }, "user:a", store.get);
    const pb = loadAgent(store.dispatch, { getAgent }, "user:b", store.get);
    b.resolve(doc({ id: "user:b", hash: "hb" }));
    await pb;
    a.resolve(doc({ id: "user:a", hash: "ha" }));
    await pa;
    expect(store.get().agentId).toBe("user:b");
    expect(store.get().baseHash).toBe("hb");
  });

  it("a late load/error for the old request is ignored", async () => {
    const store = live(initialState());
    const a = deferred<AgentDocOut>();
    const pa = loadAgent(store.dispatch, { getAgent: () => a.promise }, "user:a", store.get);
    await loadAgent(store.dispatch, { getAgent: async () => doc({ id: "user:b", hash: "hb" }) }, "user:b", store.get);
    a.reject(new TypeError("late"));
    await pa;
    expect(store.get().phase).toBe("listo");
    expect(store.get().agentId).toBe("user:b");
    expect(store.get().message).toBeNull();
  });

  it("same agent while dirty: skipped, nothing dispatched, draft intact", async () => {
    const dirty = run([{ type: "edit/body", body: "mine" }], loaded());
    const calls: EditorAction[] = [];
    const getAgent = vi.fn(async () => doc());
    const r = await loadAgent((x) => calls.push(x), { getAgent }, "user:demo", () => dirty);
    expect(r).toEqual({ skipped: "dirty" });
    expect(calls).toEqual([]);
    expect(getAgent).not.toHaveBeenCalled();
  });

  it("same agent while clean reloads", async () => {
    const calls: EditorAction[] = [];
    const r = await loadAgent((x) => calls.push(x), { getAgent: async () => doc() }, "user:demo", () => loaded());
    expect(r).toEqual({});
    expect(calls.map((c) => c.type)).toEqual(["load/start", "load/ok"]);
  });

  it("a different agent resets the editor but keeps rescued drafts", () => {
    const withRescue = run(
      [{ type: "edit/body", body: "mine" }, { type: "save/conflict", currentHash: "h2" }, { type: "conflict/load-new", doc: doc({ hash: "h2" }) }],
      loaded(),
    );
    expect(withRescue.rescuedDrafts).toHaveLength(1);
    const s = reduce(withRescue, { type: "load/start", agentId: "user:other", requestId: 9 });
    expect(s.rescuedDrafts).toEqual(withRescue.rescuedDrafts);
    expect(s.draft).toBeNull();
  });

  it("load/ok with another request id is ignored", () => {
    const s = reduce(initialState(), { type: "load/start", agentId: "a", requestId: 5 });
    expect(reduce(s, { type: "load/ok", doc: doc(), requestId: 4 })).toBe(s);
    expect(reduce(s, { type: "load/error", error: new Error("x"), requestId: 4 })).toBe(s);
  });
});

describe("fix 3: rescued drafts", () => {
  const conflictRound = (s: EditorState, body: string, hash: string) =>
    run(
      [
        { type: "edit/body", body },
        { type: "save/conflict", currentHash: hash },
        { type: "conflict/load-new", doc: doc({ hash }) },
      ],
      s,
    );

  it("two conflicts in a row rescue both, newest first", () => {
    const s = conflictRound(conflictRound(loaded(), "first", "h2"), "second", "h3");
    expect(s.rescuedDrafts.map((d) => d.body)).toEqual(["second", "first"]);
    expect(hasRescued(s)).toBe(true);
  });

  it("a clean draft is not rescued", () => {
    const s = run(
      [
        { type: "edit/body", body: "x" },
        { type: "discard" },
        { type: "save/conflict", currentHash: "h2" },
        { type: "conflict/load-new", doc: doc({ hash: "h2" }) },
      ],
      loaded(),
    );
    expect(s.rescuedDrafts).toEqual([]);
    expect(hasRescued(s)).toBe(false);
  });

  it("keeps at most 5, dropping the oldest", () => {
    let s = loaded();
    for (let i = 1; i <= 7; i++) s = conflictRound(s, `d${i}`, `hh${i}`);
    expect(s.rescuedDrafts.map((d) => d.body)).toEqual(["d7", "d6", "d5", "d4", "d3"]);
  });

  it("dismiss clears all", () => {
    const s = reduce(conflictRound(loaded(), "x", "h2"), { type: "conflict/dismiss-rescued" });
    expect(s.rescuedDrafts).toEqual([]);
  });
});

describe("fix 4: validation versions", () => {
  const ok: ValidateOut = { ok: true, errors: [], warnings: [], rendered_file: "r" };
  const bad: ValidateOut = { ok: false, errors: ["bad"], warnings: [], rendered_file: "r" };

  it("draftVersion increases on edits, discard and load, not on ignored edits", () => {
    const l = loaded();
    const e = reduce(l, { type: "edit/body", body: "x" });
    expect(e.draftVersion).toBeGreaterThan(l.draftVersion);
    expect(reduce(e, { type: "discard" }).draftVersion).toBeGreaterThan(e.draftVersion);
    const ro = loaded(doc({ editable: false }));
    expect(reduce(ro, { type: "edit/body", body: "x" }).draftVersion).toBe(ro.draftVersion);
  });

  it("server errors from save/invalid stop blocking after the user edits", () => {
    const d = run([{ type: "edit/body", body: "x" }, { type: "save/start" }, { type: "save/invalid", errors: ["bad"] }], loaded());
    expect(canSave(d).reason).toBe(MSG.saveDisabledInvalid);
    const fixed = reduce(d, { type: "edit/body", body: "y" });
    expect(canSave(fixed)).toEqual({ ok: true });
  });

  it("a clean validation does not allow after an edit that breaks the draft", () => {
    const d = run([{ type: "edit/body", body: "x" }], loaded());
    const validated = reduce(d, { type: "validate/ok", result: ok, version: d.draftVersion });
    expect(canSave(validated).ok).toBe(true);
    const broken = reduce(validated, { type: "edit/field", key: "name", value: "" });
    expect(canSave(broken).reason).toBe(MSG.saveDisabledMissingName);
  });

  it("stale validation neither blocks nor allows", () => {
    const d = run([{ type: "edit/body", body: "x" }], loaded());
    const withErrors = reduce(d, { type: "validate/ok", result: bad, version: d.draftVersion });
    expect(canSave(withErrors).ok).toBe(false);
    const edited = reduce(withErrors, { type: "edit/body", body: "z" });
    expect(currentValidation(edited)).toBeNull();
    expect(canSave(edited).ok).toBe(true);
    expect(currentValidation(withErrors)?.errors).toEqual(["bad"]);
  });

  it("a late validate/ok or validate/error for an older draft is ignored", () => {
    const d1 = run([{ type: "edit/body", body: "x" }], loaded());
    const d2 = reduce(d1, { type: "edit/body", body: "y" });
    const good = reduce(d2, { type: "validate/ok", result: ok, version: d2.draftVersion });
    const late = reduce(good, { type: "validate/ok", result: bad, version: d1.draftVersion });
    expect(late).toBe(good);
    expect(reduce(good, { type: "validate/error", error: new Error("x"), version: d1.draftVersion })).toBe(good);
  });

  it("runValidate tags the result with the version at call time", async () => {
    const d1 = run([{ type: "edit/body", body: "x" }], loaded());
    const store = live(d1);
    const slow = deferred<ValidateOut>();
    const p = runValidate(store.dispatch, { validateDraft: () => slow.promise }, store.get);
    store.dispatch({ type: "edit/body", body: "y" });
    slow.resolve(bad);
    await p;
    expect(store.get().validation).toBeNull();
  });
});

describe("minor fixes", () => {
  it("runSave sends only the confirmed ids the server asked for", async () => {
    const state = run(
      [{ type: "edit/body", body: "x" }, { type: "save/risks", risks: [risk] }],
      loaded(),
    );
    const sent: Array<{ confirmed_risks: string[]; typed_name?: string }> = [];
    const deps = {
      saveAgent: async (_id: string, req: SaveRequest) => {
        sent.push(req);
        return { hash: "h9", version_id: "v", agent_id: "user:demo" };
      },
    };
    await runSave(() => {}, deps, () => state, ["r1", "bogus"], "demo");
    expect(sent[0]!.confirmed_risks).toEqual(["r1"]);
    expect(sent[0]!.typed_name).toBe("demo");
    const noRisks = run([{ type: "edit/body", body: "x" }], loaded());
    await runSave(() => {}, deps, () => noRisks, ["r1"]);
    expect(sent[1]!.confirmed_risks).toEqual([]);
  });

  it("whitespace-only name/description changes are not changes", () => {
    const s = run(
      [{ type: "edit/field", key: "name", value: " demo " }, { type: "edit/field", key: "description", value: "A demo agent  " }],
      loaded(),
    );
    expect(changedFields(s)).toEqual([]);
  });

  it("model and color treat empty string as null", () => {
    const base = loaded(doc({ frontmatter: { ...doc().frontmatter, model: null, color: null } }));
    const s = run([{ type: "edit/field", key: "model", value: "" }, { type: "edit/field", key: "color", value: "" }], base);
    expect(changedFields(s)).toEqual([]);
    const t = reduce(loaded(), { type: "edit/field", key: "model", value: "" });
    expect(changedFields(t)).toEqual(["model"]);
  });

  it("skills compare as ordered lists after trimming entries", () => {
    expect(changedFields(reduce(loaded(), { type: "edit/skills", skills: [" a", "b "] }))).toEqual([]);
    expect(changedFields(reduce(loaded(), { type: "edit/skills", skills: ["b", "a"] }))).toEqual(["skills"]);
  });

  it("save/ok keeps doc coherent with the new baseline", () => {
    const s = run(
      [
        { type: "edit/field", key: "name", value: "renamed" },
        { type: "edit/tools", tools: ["Bash"] },
        { type: "edit/body", body: "new body" },
        { type: "save/start" },
        { type: "save/ok", result: { hash: "h9", version_id: "v", agent_id: "user:renamed" } },
      ],
      loaded(),
    );
    expect(s.doc?.hash).toBe("h9");
    expect(s.doc?.id).toBe("user:renamed");
    expect(s.doc?.frontmatter.name).toBe("renamed");
    expect(s.doc?.frontmatter.tools).toEqual(["Bash"]);
    expect(s.doc?.frontmatter.extra_keys).toEqual([]);
    expect(s.doc?.body).toBe("new body");
    expect(s.doc?.display_path).toBe(doc().display_path);
  });
});

// ---------- fix round 2 ----------

describe("fix round 2: stale async outcomes", () => {
  const R = { hash: "h9", version_id: "v", agent_id: "user:demo" };
  const staleSaveOutcomes = (generation: number): EditorAction[] => [
    { type: "save/ok", result: R, generation },
    { type: "save/risks", risks: [risk], generation },
    { type: "save/conflict", currentHash: "h2", currentFile: "f", generation },
    { type: "save/locked", generation },
    { type: "save/backup-failed", generation },
    { type: "save/invalid", errors: ["e"], generation },
    { type: "save/error", error: new Error("x"), generation },
  ];
  const docB = doc({ id: "user:b", hash: "hb" });

  /** A loaded (request 1), edited and saving; then the user moves to B (request 2). */
  const switched = () => {
    const a = run([{ type: "edit/body", body: "A edit" }, { type: "save/start" }], loaded());
    return realReduce(a, { type: "load/start", agentId: "user:b", requestId: 2 });
  };

  it("outcomes of A arriving while B is loading leave the state untouched", () => {
    const s = deepFreeze(switched());
    for (const a of staleSaveOutcomes(1)) {
      expect(realReduce(s, a)).toBe(s);
    }
    expect(s.phase).toBe("cargando");
    expect(s.agentId).toBe("user:b");
  });

  it("outcomes of A arriving after B loaded and is dirty leave the draft and dirty flag of B intact", () => {
    const b = run([{ type: "load/ok", doc: docB, requestId: 2 }, { type: "edit/body", body: "B edit" }], switched());
    expect(isDirty(b)).toBe(true);
    const frozen = deepFreeze(b);
    for (const a of staleSaveOutcomes(1)) {
      const out = realReduce(frozen, a);
      expect(out).toEqual(b);
      expect(out.agentId).toBe("user:b");
      expect(out.draft?.body).toBe("B edit");
      expect(isDirty(out)).toBe(true);
    }
  });

  it("an outcome of A is ignored by generation even while B has its own save in flight", () => {
    const b = run(
      [{ type: "load/ok", doc: docB, requestId: 2 }, { type: "edit/body", body: "B edit" }, { type: "save/start" }],
      switched(),
    );
    expect(b.saving).not.toBeNull();
    for (const a of staleSaveOutcomes(1)) expect(realReduce(b, a)).toBe(b);
    // The own outcome of B (generation 2) still applies.
    expect(realReduce(b, { type: "save/ok", result: { ...R, agent_id: "user:b" }, generation: 2 }).phase).toBe("listo");
  });

  it("a save outcome without a save in flight is ignored", () => {
    const l = loaded();
    for (const a of staleSaveOutcomes(1)) expect(realReduce(l, a)).toBe(l);
  });

  it("stale conflict/load-new after switching agents changes nothing and rescues nothing", () => {
    const conflicted = run(
      [{ type: "edit/body", body: "A edit" }, { type: "save/conflict", currentHash: "h2" }],
      loaded(),
    );
    const loadingB = realReduce(conflicted, { type: "load/start", agentId: "user:b", requestId: 2 });
    const stale = { type: "conflict/load-new", doc: doc({ hash: "h2" }), generation: 1 } as const;
    expect(realReduce(loadingB, stale)).toBe(loadingB);
    const b = run([{ type: "load/ok", doc: docB, requestId: 2 }, { type: "edit/body", body: "B edit" }], loadingB);
    const out = realReduce(deepFreeze(b), stale);
    expect(out).toBe(b);
    expect(out.rescuedDrafts).toEqual([]);
    expect(out.agentId).toBe("user:b");
    expect(realReduce(b, { type: "conflict/load-new-error", error: new Error("x"), generation: 1 })).toBe(b);
  });

  it("load-new outside a conflict is ignored even with the current generation", () => {
    const l = loaded();
    expect(realReduce(l, { type: "conflict/load-new", doc: doc(), generation: 1 })).toBe(l);
    expect(realReduce(l, { type: "conflict/load-new-error", error: new Error("x"), generation: 1 })).toBe(l);
  });

  it("a late validate result of another generation is ignored even with the same version", () => {
    const s = loaded();
    const v: ValidateOut = { ok: false, errors: ["bad"], warnings: [], rendered_file: "r" };
    expect(realReduce(s, { type: "validate/ok", result: v, version: s.draftVersion, generation: 99 })).toBe(s);
    expect(realReduce(s, { type: "validate/error", error: new Error("x"), version: s.draftVersion, generation: 99 })).toBe(s);
  });

  it("end to end: a slow runSave of A resolving after the switch to B does not touch B", async () => {
    const store = live(run([{ type: "edit/body", body: "A edit" }], loaded()));
    const slow = deferred<{ hash: string; version_id: string; agent_id: string }>();
    const p = runSave(store.dispatch, { saveAgent: () => slow.promise }, store.get, []);
    expect(store.get().phase).toBe("guardando");
    await loadAgent(store.dispatch, { getAgent: async () => docB }, "user:b", store.get);
    store.dispatch({ type: "edit/body", body: "B edit" });
    const before = store.get();
    slow.resolve(R);
    await p;
    expect(store.get()).toBe(before);
    expect(store.get().agentId).toBe("user:b");
    expect(changedFields(store.get())).toEqual(["body"]);
  });

  it("end to end: a slow runSave of A failing with a conflict does not flip B to conflicto", async () => {
    const store = live(run([{ type: "edit/body", body: "A edit" }], loaded()));
    const slow = deferred<never>();
    const p = runSave(store.dispatch, { saveAgent: () => slow.promise }, store.get, []);
    const hold = deferred<AgentDocOut>();
    const pb = loadAgent(store.dispatch, { getAgent: () => hold.promise }, "user:b", store.get);
    slow.reject(new StudioError(409, "conflict", "m", { current_hash: "h2" }));
    await p;
    expect(store.get().phase).toBe("cargando");
    hold.resolve(docB);
    await pb;
    expect(store.get().phase).toBe("listo");
    expect(store.get().conflict).toBeNull();
  });

  it("a second runSave while saving is rejected", async () => {
    const store = live(run([{ type: "edit/body", body: "x" }], loaded()));
    const slow = deferred<{ hash: string; version_id: string; agent_id: string }>();
    const saveAgent = vi.fn(() => slow.promise);
    const first = runSave(store.dispatch, { saveAgent }, store.get, []);
    await runSave(store.dispatch, { saveAgent }, store.get, []);
    expect(saveAgent).toHaveBeenCalledTimes(1);
    slow.resolve(R);
    await first;
    expect(store.get().phase).toBe("listo");
  });

  it("a duplicate save/start while one is in flight keeps the first snapshot", () => {
    const first = run([{ type: "edit/body", body: "first" }, { type: "save/start" }], loaded());
    const again = realReduce(first, { type: "save/start", draft: { body: "second" }, version: 99, generation: 1 });
    expect(again).toBe(first);
  });

  it("load-new failure while the user edited sets the message and keeps conflicto", async () => {
    const conflicted = run([{ type: "edit/body", body: "x" }, { type: "save/conflict", currentHash: "h2" }], loaded());
    const store = live(conflicted);
    const hold = deferred<AgentDocOut>();
    const p = loadNewAfterConflict(store.dispatch, { getAgent: () => hold.promise }, "user:demo", store.get);
    store.dispatch({ type: "edit/body", body: "typed meanwhile" });
    hold.reject(new TypeError("offline"));
    await p;
    expect(store.get().phase).toBe("conflicto");
    expect(store.get().message).toBe(MSG.network);
    expect(store.get().draft?.body).toBe("typed meanwhile");
  });

  it("a successful load-new through the helper still works in conflicto", async () => {
    const conflicted = run([{ type: "edit/body", body: "x" }, { type: "save/conflict", currentHash: "h2" }], loaded());
    const store = live(conflicted);
    await loadNewAfterConflict(store.dispatch, { getAgent: async () => doc({ hash: "h2", body: "theirs" }) }, "user:demo", store.get);
    expect(store.get().phase).toBe("listo");
    expect(store.get().draft?.body).toBe("theirs");
    expect(store.get().rescuedDrafts).toHaveLength(1);
  });

  it("save/ok after a discard during the save behaves as in round 1", () => {
    let s = run([{ type: "edit/body", body: "sent" }, { type: "save/start" }], loaded());
    s = reduce(s, { type: "discard" });
    s = reduce(s, { type: "save/ok", result: R });
    expect(s.original?.body).toBe("sent");
    expect(s.draft?.body).toBe("Line one\nLine two\n");
    expect(isDirty(s)).toBe(true);
  });
});

// ---------- fix round 3: live-state getter contract ----------

describe("fix round 3: helpers read the live state through a getter", () => {
  const R = { hash: "h9", version_id: "v", agent_id: "user:demo" };
  const docB = doc({ id: "user:b", hash: "hb" });
  const stateA = () => run([{ type: "edit/body", body: "A edit" }], loaded());
  const stateB = () =>
    run(
      [{ type: "load/start", agentId: "user:b", requestId: 2 }, { type: "load/ok", doc: docB, requestId: 2 }, { type: "edit/body", body: "B edit" }],
      stateA(),
    );
  /** Getter that yields the given states in order, then keeps the last one. */
  const sequence = (...states: EditorState[]) => {
    let i = 0;
    return () => states[Math.min(i++, states.length - 1)]!;
  };

  it("runSave aborts when the live state switched to B before the network call", async () => {
    const saveAgent = vi.fn(async () => R);
    const actions: EditorAction[] = [];
    const r = await runSave((a) => actions.push(a), { saveAgent }, sequence(stateA(), stateB()), []);
    expect(r).toEqual({ aborted: "stale" });
    expect(saveAgent).not.toHaveBeenCalled();
    expect(actions).toEqual([]);
  });

  it("original repro with the getter: nothing saved and B never enters guardando", async () => {
    const store = live(stateB());
    const saveAgent = vi.fn(async () => R);
    const r = await runSave(store.dispatch, { saveAgent }, sequence(stateA(), store.get()), []);
    expect(r).toEqual({ aborted: "stale" });
    expect(saveAgent).not.toHaveBeenCalled();
    expect(store.get().phase).toBe("listo");
    expect(store.get().saving).toBeNull();
    expect(changedFields(store.get())).toEqual(["body"]);
  });

  it("runSave aborts when canSave no longer holds at the re-check", async () => {
    const saveAgent = vi.fn(async () => R);
    const clean = loaded();
    const r = await runSave(() => {}, { saveAgent }, sequence(stateA(), clean), []);
    expect(r).toEqual({ aborted: "stale" });
    expect(saveAgent).not.toHaveBeenCalled();
  });

  it("runSave does nothing and says blocked when it cannot save at the start", async () => {
    const saveAgent = vi.fn(async () => R);
    const actions: EditorAction[] = [];
    const r = await runSave((a) => actions.push(a), { saveAgent }, () => loaded(), []);
    expect(r).toEqual({ aborted: "blocked" });
    expect(actions).toEqual([]);
  });

  it("save/start of an old generation leaves B untouched", () => {
    const b = deepFreeze(stateB());
    expect(realReduce(b, { type: "save/start", draft: { body: "A edit" }, version: 1, generation: 1 })).toBe(b);
    expect(realReduce(b, { type: "save/start", generation: 2 }).phase).toBe("guardando");
  });

  it("happy path with a stable getter returns {} and applies the outcome", async () => {
    const store = live(stateA());
    const r = await runSave(store.dispatch, { saveAgent: async () => R, now: () => 5 }, store.get, []);
    expect(r).toEqual({});
    expect(store.get().phase).toBe("listo");
    expect(isDirty(store.get())).toBe(false);
    expect(store.get().savedAt).toBe(5);
  });

  it("every outcome reaches the live state with a stable getter", async () => {
    const cases: Array<[unknown, (s: EditorState) => void]> = [
      [new StudioError(428, "confirmation_required", "m", { risks: [risk] }), (s) => expect(s.pendingRisks).toEqual([risk])],
      [new StudioError(409, "conflict", "m", { current_hash: "h2" }), (s) => expect(s.phase).toBe("conflicto")],
      [new StudioError(423, "locked", "m"), (s) => expect(s.phase).toBe("bloqueado")],
      [new StudioError(500, "backup_failed", "m"), (s) => expect(s.message).toBe(MSG.backupFailed)],
      [new StudioError(422, "invalid", "m", { errors: ["e"] }), (s) => expect(currentValidation(s)?.errors).toEqual(["e"])],
      [new TypeError("offline"), (s) => expect(s.message).toBe(MSG.network)],
    ];
    for (const [err, check] of cases) {
      const store = live(stateA());
      await runSave(store.dispatch, { saveAgent: async () => Promise.reject(err) }, store.get, []);
      if (store.get().phase === "guardando") throw new Error("stuck in guardando");
      check(store.get());
      expect(changedFields(store.get())).toEqual(["body"]);
    }
  });

  it("runValidate aborts without calling the API when the live agent changed", async () => {
    const validateDraft = vi.fn(async () => ({ ok: true, errors: [], warnings: [], rendered_file: "r" }));
    const actions: EditorAction[] = [];
    const r = await runValidate((a) => actions.push(a), { validateDraft }, sequence(stateA(), stateB()));
    expect(r).toEqual({ aborted: "stale" });
    expect(validateDraft).not.toHaveBeenCalled();
    expect(actions).toEqual([]);
  });

  it("runValidate result arriving after the switch to B does not clobber B", async () => {
    const store = live(stateA());
    const slow = deferred<ValidateOut>();
    const p = runValidate(store.dispatch, { validateDraft: () => slow.promise }, store.get);
    await loadAgent(store.dispatch, { getAgent: async () => docB }, "user:b", store.get);
    const before = store.get();
    slow.resolve({ ok: false, errors: ["bad"], warnings: [], rendered_file: "r" });
    await p;
    expect(store.get()).toBe(before);
  });

  it("loadNewAfterConflict aborts without calling the API when the live state is no longer that conflict", async () => {
    const conflicted = run([{ type: "edit/body", body: "x" }, { type: "save/conflict", currentHash: "h2" }], loaded());
    const getAgent = vi.fn(async () => doc({ hash: "h2" }));
    const actions: EditorAction[] = [];
    const r = await loadNewAfterConflict((a) => actions.push(a), { getAgent }, "user:demo", sequence(conflicted, stateB()));
    expect(r).toEqual({ aborted: "stale" });
    expect(getAgent).not.toHaveBeenCalled();
    expect(actions).toEqual([]);
  });

  it("loadNewAfterConflict document arriving after the switch to B does not clobber B", async () => {
    const conflicted = run([{ type: "edit/body", body: "x" }, { type: "save/conflict", currentHash: "h2" }], loaded());
    const store = live(conflicted);
    const slow = deferred<AgentDocOut>();
    const p = loadNewAfterConflict(store.dispatch, { getAgent: () => slow.promise }, "user:demo", store.get);
    await loadAgent(store.dispatch, { getAgent: async () => docB }, "user:b", store.get);
    store.dispatch({ type: "edit/body", body: "B edit" });
    const before = store.get();
    slow.resolve(doc({ hash: "h2" }));
    await p;
    expect(store.get()).toBe(before);
    expect(store.get().rescuedDrafts).toEqual([]);
  });

  it("loadAgent reads the live state: dirty same agent is skipped, then allowed after discard", async () => {
    const store = live(stateA());
    const getAgent = vi.fn(async () => doc());
    expect(await loadAgent(store.dispatch, { getAgent }, "user:demo", store.get)).toEqual({ skipped: "dirty" });
    expect(getAgent).not.toHaveBeenCalled();
    store.dispatch({ type: "discard" });
    expect(await loadAgent(store.dispatch, { getAgent }, "user:demo", store.get)).toEqual({});
    expect(getAgent).toHaveBeenCalledTimes(1);
  });
});
