import { describe, expect, it, vi } from "vitest";
import { initialState, reduce, type EditorAction, type EditorState } from "./estudioState";
import { createEditorStore } from "./estudioStore";
import { runRemoveLesson } from "./memoriaQuitar";
import { MSG } from "./mensajes";
import { StudioError, type AgentDocOut, type MemoryOut } from "./studioTypes";

function doc(over: Partial<AgentDocOut> = {}): AgentDocOut {
  return {
    id: "user:demo", scope: "user", editable: true, read_only_reason: null, display_path: "p", hash: "h1", mtime: 1,
    frontmatter: { name: "demo", description: "d", model: "sonnet", color: null, tools: null, skills: [], extra_keys: [] },
    body: "x\n", sections: [], managed_blocks: {}, warnings: [], ...over,
  };
}
const memory: MemoryOut = {
  lessons: [
    { id: "b1", text: "uno", round: null, active: true },
    { id: "b2", text: "dos", round: null, active: true },
  ],
  block_hash: "bh", hash: "FILEHASH", warnings: [],
};
const run = (actions: EditorAction[], from: EditorState = initialState()) => actions.reduce(reduce, from);
const loadedState = (d: AgentDocOut = doc()) =>
  run([{ type: "load/start", agentId: d.id, requestId: 1 }, { type: "load/ok", doc: d, requestId: 1 }]);
const mk = (initial: EditorState = loadedState()) => {
  const store = createEditorStore(initial);
  const deps = {
    putMemory: vi.fn(async (_id: string, _req: unknown) => ({ hash: "h2", version_id: "v2" })),
    getAgent: vi.fn(async (_id: string) => doc({ hash: "h2", body: "y\n" })),
  };
  return { store, deps };
};

describe("runRemoveLesson", () => {
  it("sends the whole-file hash and the remaining texts, then reloads the agent", async () => {
    const { store, deps } = mk();
    const r = await runRemoveLesson(store.dispatch, deps, store.getState, memory, 0);
    expect(deps.putMemory).toHaveBeenCalledWith("user:demo", { base_hash: "FILEHASH", lessons: [{ text: "dos", active: true }] });
    expect(r).toEqual({ status: "done", reloaded: true });
    expect(deps.getAgent).toHaveBeenCalledTimes(1);
    expect(store.getState().baseHash).toBe("h2");
  });
  it("does not reload over an edit typed meanwhile", async () => {
    const { store, deps } = mk();
    deps.putMemory.mockImplementation(async () => {
      store.dispatch({ type: "edit/body", body: "typed" });
      return { hash: "h2", version_id: "v2" };
    });
    const r = await runRemoveLesson(store.dispatch, deps, store.getState, memory, 0);
    expect(r).toEqual({ status: "done", reloaded: false });
    expect(deps.getAgent).not.toHaveBeenCalled();
    expect(store.getState().draft?.body).toBe("typed");
  });
  it("409 raises the external banner and reports a conflict", async () => {
    const { store, deps } = mk();
    deps.putMemory.mockRejectedValue(new StudioError(409, "conflict", "m", { current_hash: "h9" }));
    const r = await runRemoveLesson(store.dispatch, deps, store.getState, memory, 0);
    expect(r).toEqual({ status: "conflict" });
    expect(store.getState().external).toEqual({ currentHash: "h9" });
    expect(deps.getAgent).not.toHaveBeenCalled();
    expect(MSG.memoriaConflict).toBe("No se pudo quitar: el archivo cambió fuera de la app. Carga la versión nueva y vuelve a intentarlo.");
  });
  it("422 / 403 / 423 / network errors become a described error", async () => {
    for (const e of [
      new StudioError(422, "invalid", "Lección no válida"),
      new StudioError(403, "forbidden_for_source", "x"),
      new StudioError(423, "locked", "x"),
      new TypeError("fetch failed"),
    ]) {
      const { store, deps } = mk();
      deps.putMemory.mockRejectedValue(e);
      const r = await runRemoveLesson(store.dispatch, deps, store.getState, memory, 1);
      expect(r.status).toBe("error");
      expect((r as { message: string }).message.length).toBeGreaterThan(0);
      expect(store.getState().external).toBeNull();
    }
  });
  it("refuses with no API call when read-only, dirty, saving or busy", async () => {
    const cases: EditorState[] = [
      loadedState(doc({ editable: false, read_only_reason: "x" })),
      run([{ type: "edit/body", body: "mine" }], loadedState()),
      run([{ type: "edit/body", body: "mine" }, { type: "save/start", generation: 1 }], loadedState()),
    ];
    for (const s of cases) {
      const { store, deps } = mk(s);
      const r = await runRemoveLesson(store.dispatch, deps, store.getState, memory, 0);
      expect(r).toEqual({ status: "aborted", reason: "blocked" });
      expect(deps.putMemory).not.toHaveBeenCalled();
    }
    const { store, deps } = mk();
    expect(await runRemoveLesson(store.dispatch, deps, store.getState, memory, 0, true)).toEqual({ status: "aborted", reason: "blocked" });
    expect(deps.putMemory).not.toHaveBeenCalled();
  });
  it("refuses an index out of range without calling the API", async () => {
    const { store, deps } = mk();
    expect(await runRemoveLesson(store.dispatch, deps, store.getState, memory, 5)).toEqual({ status: "aborted", reason: "invalid" });
    expect(deps.putMemory).not.toHaveBeenCalled();
  });
  it("aborts silently when the load generation moved on during the call", async () => {
    const { store, deps } = mk();
    deps.putMemory.mockImplementation(async () => {
      store.dispatch({ type: "load/start", agentId: "user:other", requestId: 2 });
      return { hash: "h2", version_id: "v2" };
    });
    const r = await runRemoveLesson(store.dispatch, deps, store.getState, memory, 0);
    expect(r).toEqual({ status: "aborted", reason: "stale" });
    expect(deps.getAgent).not.toHaveBeenCalled();
  });
  it("a stale 409 does not raise a banner", async () => {
    const { store, deps } = mk();
    deps.putMemory.mockImplementation(async () => {
      store.dispatch({ type: "load/start", agentId: "user:other", requestId: 2 });
      throw new StudioError(409, "conflict", "m", { current_hash: "h9" });
    });
    const r = await runRemoveLesson(store.dispatch, deps, store.getState, memory, 0);
    expect(r).toEqual({ status: "aborted", reason: "stale" });
    expect(store.getState().external).toBeNull();
  });
});
