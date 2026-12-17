import { describe, expect, it } from "vitest";
import { initialState, reduce, type EditorAction, type EditorState } from "./estudioState";
import { confirmReduce, canRemove, focusAfterClose, idleConfirm, lessonRows, lessonsAfterRemoval, MEMORIA_TAB } from "./memoriaModel";
import { TAB_LABELS } from "./mensajes";
import type { AgentDocOut, Lesson } from "./studioTypes";

const L = (id: string, text: string): Lesson => ({ id, text, round: null, active: true });
const lessons = [L("b1", "uno"), L("b2", "dos"), L("b3", "tres")];

function doc(): AgentDocOut {
  return {
    id: "user:demo", scope: "user", editable: true, read_only_reason: null, display_path: "p", hash: "h1", mtime: 1,
    frontmatter: { name: "demo", description: "d", model: "sonnet", color: null, tools: null, skills: [], extra_keys: [] },
    body: "x\n", sections: [], managed_blocks: {}, warnings: [],
  };
}
const run = (actions: EditorAction[], from: EditorState = initialState()) => actions.reduce(reduce, from);
const loaded = () => run([{ type: "load/start", agentId: "user:demo", requestId: 1 }, { type: "load/ok", doc: doc(), requestId: 1 }]);
const readonly = () =>
  run([{ type: "load/start", agentId: "user:demo", requestId: 1 }, { type: "load/ok", doc: { ...doc(), editable: false, read_only_reason: "x" }, requestId: 1 }]);

describe("tab index", () => {
  it("points at Memoria", () => expect(TAB_LABELS[MEMORIA_TAB]).toBe("Memoria"));
});

describe("lessonRows", () => {
  it("keeps order and numbers rows", () => {
    expect(lessonRows(lessons).map((r) => [r.index, r.id, r.text])).toEqual([[0, "b1", "uno"], [1, "b2", "dos"], [2, "b3", "tres"]]);
  });
  it("is empty for no lessons", () => expect(lessonRows([])).toEqual([]));
});

describe("lessonsAfterRemoval", () => {
  it("drops one lesson, keeps order, texts only, active true", () => {
    expect(lessonsAfterRemoval(lessons, 1)).toEqual([{ text: "uno", active: true }, { text: "tres", active: true }]);
  });
  it("never mutates its input", () => {
    const copy = JSON.parse(JSON.stringify(lessons));
    Object.freeze(lessons);
    lessonsAfterRemoval(lessons, 0);
    expect(lessons).toEqual(copy);
  });
  it("returns null for an index out of range", () => {
    expect(lessonsAfterRemoval(lessons, 3)).toBeNull();
    expect(lessonsAfterRemoval(lessons, -1)).toBeNull();
    expect(lessonsAfterRemoval(lessons, 1.5)).toBeNull();
  });
  it("can remove the last remaining lesson", () => {
    expect(lessonsAfterRemoval([L("b1", "solo")], 0)).toEqual([]);
  });
});

describe("canRemove", () => {
  it("allows a clean, loaded, idle editor", () => expect(canRemove(loaded(), false)).toEqual({ ok: true }));
  it("hides in read-only agents", () => expect(canRemove(readonly(), false)).toEqual({ ok: false, hidden: true }));
  it("refuses while the draft is dirty, with the reason", () => {
    const r = canRemove(run([{ type: "edit/body", body: "mine" }], loaded()), false);
    expect(r).toEqual({ ok: false, reason: "Guarda o descarta tus cambios antes de quitar lecciones." });
  });
  it("refuses while a save is in flight", () => {
    const s = run([{ type: "edit/body", body: "mine" }, { type: "save/start", generation: 1 }], loaded());
    expect(s.phase).toBe("guardando");
    const r = canRemove(s, false);
    expect(r.ok).toBe(false);
    expect(r.reason).toBeTruthy();
  });
  it("refuses while another operation is busy", () => {
    const r = canRemove(loaded(), true);
    expect(r.ok).toBe(false);
    expect(r.reason).toBeTruthy();
  });
  it("refuses when the editor is not loaded", () => {
    const r = canRemove(initialState(), false);
    expect(r.ok).toBe(false);
    expect(r.reason).toBeTruthy();
  });
});

describe("confirmReduce", () => {
  it("idle -> confirm on ask", () => {
    expect(confirmReduce(idleConfirm, { type: "ask", index: 1, id: "b2" })).toEqual({ kind: "confirm", index: 1, id: "b2" });
  });
  it("asking another row moves the confirmation", () => {
    const s = confirmReduce(idleConfirm, { type: "ask", index: 1, id: "b2" });
    expect(confirmReduce(s, { type: "ask", index: 0, id: "b1" })).toEqual({ kind: "confirm", index: 0, id: "b1" });
  });
  it("cancel closes only a confirmation", () => {
    const s = confirmReduce(idleConfirm, { type: "ask", index: 1, id: "b2" });
    expect(confirmReduce(s, { type: "cancel" })).toBe(idleConfirm);
    const removing = confirmReduce(s, { type: "start" });
    expect(removing).toEqual({ kind: "removing", index: 1, id: "b2" });
    expect(confirmReduce(removing, { type: "cancel" })).toBe(removing);
  });
  it("start needs a confirmation", () => {
    expect(confirmReduce(idleConfirm, { type: "start" })).toBe(idleConfirm);
  });
  it("ask is ignored while removing", () => {
    const removing = { kind: "removing", index: 1, id: "b2" } as const;
    expect(confirmReduce(removing, { type: "ask", index: 0, id: "b1" })).toBe(removing);
  });
  it("finish and reset always go back to idle", () => {
    const removing = { kind: "removing", index: 1, id: "b2" } as const;
    expect(confirmReduce(removing, { type: "finish" })).toBe(idleConfirm);
    expect(confirmReduce(removing, { type: "reset" })).toBe(idleConfirm);
  });
});

describe("focusAfterClose", () => {
  it("returns to the row button after cancel", () => {
    expect(focusAfterClose("cancel", 2, 3)).toEqual({ target: "button", index: 2 });
  });
  it("goes to the list after a removal, or to the empty message", () => {
    expect(focusAfterClose("removed", 0, 2)).toEqual({ target: "list" });
    expect(focusAfterClose("removed", 0, 0)).toEqual({ target: "empty" });
  });
});
