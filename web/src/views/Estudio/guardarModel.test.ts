import { describe, expect, it, vi } from "vitest";
import { initialState, reduce, type EditorAction, type EditorState } from "./estudioState";
import {
  canUndo,
  conflictOptions,
  externalLoadLabel,
  copyToClipboard,
  focusPolicy,
  hashAfterRename,
  isHashOf,
  needsOverwriteConfirmation,
  noticeVisible,
  olderVersionId,
  rescuedDraftToText,
  saveOutcome,
  topAlert,
  type Notice,
} from "./guardarModel";
import { MSG } from "./mensajes";
import type { AgentDocOut, Draft } from "./studioTypes";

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

const run = (actions: EditorAction[], from: EditorState = initialState()) => actions.reduce(reduce, from);
const loaded = () =>
  run([
    { type: "load/start", agentId: "user:demo", requestId: 1 },
    { type: "load/ok", doc: doc(), requestId: 1 },
  ]);
const dirty = () => run([{ type: "edit/body", body: "changed" }], loaded());
const conflicted = (s = dirty()) =>
  run(
    [
      { type: "save/start", generation: 1 },
      { type: "save/conflict", currentHash: "h2", generation: 1 },
    ],
    s,
  );

describe("conflictOptions", () => {
  it("offers all three options in a conflict with a dirty draft", () => {
    expect(conflictOptions(conflicted())).toEqual(["load-new", "view-diff", "keep-mine"]);
  });
  it("does not offer keep-mine when the draft is clean again", () => {
    const s = run([{ type: "discard" }], conflicted());
    expect(conflictOptions(s)).toEqual(["load-new", "view-diff"]);
  });
  it("offers load-new and view-diff for an external change, never keep-mine", () => {
    const s = run([{ type: "external/changed", currentHash: "h9" }], dirty());
    expect(conflictOptions(s)).toEqual(["load-new", "view-diff"]);
  });
  it("offers nothing otherwise", () => {
    expect(conflictOptions(loaded())).toEqual([]);
    expect(conflictOptions(dirty())).toEqual([]);
    expect(conflictOptions(initialState())).toEqual([]);
  });
  it("offers nothing while a save is in flight, even with an external flag", () => {
    const s = run([{ type: "external/changed", currentHash: "h9" }, { type: "save/start", generation: 1 }], dirty());
    expect(conflictOptions(s)).toEqual([]);
  });
});

describe("needsOverwriteConfirmation", () => {
  it("is true only in a conflict with something to overwrite with", () => {
    expect(needsOverwriteConfirmation(conflicted())).toBe(true);
    expect(needsOverwriteConfirmation(dirty())).toBe(false);
    expect(needsOverwriteConfirmation(loaded())).toBe(false);
    expect(needsOverwriteConfirmation(run([{ type: "discard" }], conflicted()))).toBe(false);
  });
  it("is false once keep-mine rebased the hash", () => {
    expect(needsOverwriteConfirmation(run([{ type: "conflict/keep-mine" }], conflicted()))).toBe(false);
  });
});

describe("hashAfterRename", () => {
  it("is null when the id did not change", () => {
    expect(hashAfterRename("user:demo", "user:demo")).toBeNull();
  });
  it("builds the encoded editor hash for a new id", () => {
    expect(hashAfterRename("user:demo", "user:nuevo nombre")).toBe("#/estudio/user%3Anuevo%20nombre");
  });
  it("is null for an empty new id", () => {
    expect(hashAfterRename("user:demo", "")).toBeNull();
  });
});

describe("isHashOf", () => {
  it("matches the editor hash of an id, encoded or not", () => {
    expect(isHashOf("#/estudio/user%3Ademo", "user:demo")).toBe(true);
    expect(isHashOf("#/estudio/user:demo", "user:demo")).toBe(true);
  });
  it("rejects other routes and other ids", () => {
    expect(isHashOf("#/dex", "user:demo")).toBe(false);
    expect(isHashOf("#/estudio/user%3Aother", "user:demo")).toBe(false);
    expect(isHashOf("#/estudio/%E0%A4%A", "user:demo")).toBe(false);
  });
  it("ignores a query string", () => {
    expect(isHashOf("#/estudio/user%3Ademo?x=1", "user:demo")).toBe(true);
  });
});

describe("focusPolicy", () => {
  it("moves focus to the alert only for a conflict", () => {
    expect(focusPolicy("conflicto")).toBe("alert");
    for (const p of ["cargando", "listo", "guardando", "bloqueado", "solo-lectura", "error"] as const) {
      expect(focusPolicy(p)).toBe("none");
    }
  });
});

describe("rescuedDraftToText", () => {
  const draft: Draft = {
    frontmatter: {
      name: "demo",
      description: "A demo",
      model: "sonnet",
      color: null,
      tools: ["Read", "Grep"],
      skills: ["a", "b"],
    },
    body: "Line one\r\nLine two\n",
  };
  it("is stable, readable plain text with LF line endings", () => {
    const t = rescuedDraftToText(draft);
    expect(t).toBe(rescuedDraftToText(draft));
    expect(t).toBe(
      [
        "Nombre: demo",
        "Cuándo usarlo: A demo",
        "Modelo: sonnet",
        "Herramientas: Read, Grep",
        "Skills: a, b",
        "",
        "Instrucciones:",
        "Line one",
        "Line two",
        "",
      ].join("\n"),
    );
    expect(t).not.toContain("\r");
  });
  it("says Todas when tools is null and skips empty fields", () => {
    const t = rescuedDraftToText({ frontmatter: { name: "x", description: "", model: null, color: "blue", tools: null, skills: [] }, body: "" });
    expect(t).toContain("Herramientas: Todas");
    expect(t).toContain("Color: blue");
    expect(t).not.toContain("Modelo");
    expect(t).not.toContain("Skills");
    expect(t).not.toContain("Cuándo usarlo");
  });
  it("copes with an empty draft", () => {
    expect(rescuedDraftToText({})).toBe("");
  });
});

describe("topAlert", () => {
  it("shows the state message (backup failed, too large, network)", () => {
    const s = run(
      [
        { type: "save/start", generation: 1 },
        { type: "save/backup-failed", generation: 1 },
      ],
      dirty(),
    );
    expect(topAlert(s, null)).toEqual({ kind: "message", text: MSG.backupFailed });
  });
  it("does not repeat the locked message or the read-only reason (they have their own banner)", () => {
    const locked = run([{ type: "save/start", generation: 1 }, { type: "save/locked", generation: 1 }], dirty());
    expect(topAlert(locked, null)).toBeNull();
    const ro = run(
      [{ type: "load/start", agentId: "p", requestId: 2 }, { type: "load/ok", doc: doc({ editable: false, read_only_reason: "plugin" }), requestId: 2 }],
      initialState(),
    );
    expect(topAlert(ro, null)).toBeNull();
  });
  it("shows the load-new failure inside a conflict", () => {
    const s = run([{ type: "conflict/load-new-error", error: new TypeError("x"), generation: 1 }], conflicted());
    expect(topAlert(s, null)).toEqual({ kind: "message", text: MSG.network });
  });
  it("lists the save validation errors only for the attempt that failed and the same draft", () => {
    const s = run(
      [
        { type: "save/start", generation: 1 },
        { type: "save/invalid", errors: ["Falta algo"], generation: 1 },
      ],
      dirty(),
    );
    expect(topAlert(s, null)).toBeNull();
    expect(topAlert(s, s.draftVersion)).toEqual({ kind: "invalid", errors: ["Falta algo"] });
    const edited = run([{ type: "edit/body", body: "again" }], s);
    expect(topAlert(edited, s.draftVersion)).toBeNull();
  });
  it("never alerts on live validation errors without a failed save", () => {
    const s = run([{ type: "validate/ok", result: { ok: false, errors: ["e"], warnings: [], rendered_file: "x" }, version: dirty().draftVersion, generation: 1 }], dirty());
    expect(topAlert(s, null)).toBeNull();
  });
});

describe("saveOutcome", () => {
  const before = dirty();
  const risk = { id: "tool:Bash", text: "t", level: "high" };
  const sent = (a: EditorAction) => run([{ type: "save/start", generation: 1 }, a], before);
  it("a save answered with the base hash wrote nothing", () => {
    expect(
      saveOutcome({}, before, sent({ type: "save/ok", result: { hash: "h1", version_id: "v0", agent_id: "user:demo" }, generation: 1 })),
    ).toBe("unchanged");
  });
  it("classifies every result", () => {
    expect(saveOutcome({ aborted: "stale" }, before, before)).toBe("aborted");
    expect(
      saveOutcome({}, before, sent({ type: "save/ok", result: { hash: "n", version_id: "v", agent_id: "user:demo" }, generation: 1 })),
    ).toBe("saved");
    expect(saveOutcome({}, before, sent({ type: "save/risks", risks: [risk], generation: 1 }))).toBe("risks");
    expect(saveOutcome({}, before, sent({ type: "save/conflict", currentHash: "h2", generation: 1 }))).toBe("conflict");
    expect(saveOutcome({}, before, sent({ type: "save/locked", generation: 1 }))).toBe("locked");
    expect(saveOutcome({}, before, sent({ type: "save/invalid", errors: ["e"], generation: 1 }))).toBe("invalid");
    expect(saveOutcome({}, before, sent({ type: "save/backup-failed", generation: 1 }))).toBe("other");
    expect(saveOutcome({}, before, sent({ type: "save/error", error: new TypeError("x"), generation: 1 }))).toBe("other");
  });
  it("does not mistake leftover risks of an earlier attempt for a new 428", () => {
    const withRisks = run([{ type: "save/start", generation: 1 }, { type: "save/risks", risks: [risk], generation: 1 }], before);
    const after = run([{ type: "save/start", generation: 1 }, { type: "save/error", error: new TypeError("x"), generation: 1 }], withRisks);
    expect(saveOutcome({}, withRisks, after)).toBe("other");
  });
});

describe("notices", () => {
  const saved: Notice = { kind: "saved", version: 3, versionId: "v2", olderId: "v1" };
  it("is visible only for the draft version it was created for", () => {
    const s = { ...loaded(), draftVersion: 3 };
    expect(noticeVisible(saved, s)).toBe(true);
    expect(noticeVisible(saved, { ...s, draftVersion: 4 })).toBe(false);
    expect(noticeVisible(null, s)).toBe(false);
  });
  it("is hidden when the screen shows no editor", () => {
    expect(noticeVisible(saved, { ...loaded(), draftVersion: 3, phase: "error" })).toBe(false);
    expect(noticeVisible(saved, { ...loaded(), draftVersion: 3, phase: "cargando" })).toBe(false);
  });
  it("offers Deshacer only when an older version is known", () => {
    expect(canUndo(saved)).toBe(true);
    expect(canUndo({ ...saved, olderId: null })).toBe(false);
    expect(canUndo({ ...saved, olderId: undefined })).toBe(false);
    expect(canUndo({ kind: "undone", version: 1 })).toBe(false);
  });
});

describe("externalLoadLabel", () => {
  it("is plain for a clean draft and explains the rescue for a dirty one", () => {
    expect(externalLoadLabel(false)).toBe("Cargar el nuevo");
    expect(externalLoadLabel(true)).toBe("Cargar el nuevo (guardar mis cambios aparte)");
  });
});

describe("undo conflict text", () => {
  it("never repeats the external banner sentence", () => {
    expect(MSG.undoConflict).not.toBe(MSG.conflictBanner);
    expect(MSG.undoConflict).toContain("No se pudo deshacer");
    expect(MSG.undoConflict).not.toContain(MSG.conflictBanner);
  });
});

describe("olderVersionId", () => {
  const list = [{ id: "v3" }, { id: "v2" }, { id: "v1" }];
  it("finds the version right after the given one (the list is newest first)", () => {
    expect(olderVersionId(list, "v3")).toBe("v2");
    expect(olderVersionId(list, "v2")).toBe("v1");
  });
  it("is null for the oldest, an unknown id or an empty list", () => {
    expect(olderVersionId(list, "v1")).toBeNull();
    expect(olderVersionId(list, "zzz")).toBeNull();
    expect(olderVersionId([], "v1")).toBeNull();
  });
});

describe("copyToClipboard", () => {
  it("writes the text and reports success", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await copyToClipboard("hola", { writeText })).toBe("copied");
    expect(writeText).toHaveBeenCalledWith("hola");
  });
  it("reports unavailable without a clipboard", async () => {
    expect(await copyToClipboard("hola", undefined)).toBe("unavailable");
  });
  it("reports failed when the browser refuses", async () => {
    expect(await copyToClipboard("hola", { writeText: () => Promise.reject(new Error("denied")) })).toBe("failed");
  });
  it("reports failed when writeText throws synchronously", async () => {
    expect(
      await copyToClipboard("hola", {
        writeText: () => {
          throw new Error("denied");
        },
      }),
    ).toBe("failed");
  });
});
