import { describe, expect, it, vi } from "vitest";
import { initialState, reduce, type EditorAction, type EditorState } from "./estudioState";
import { createEditorStore } from "./estudioStore";
import {
  canRemove,
  classifyMemoryConflict,
  initialMemoryFetch,
  memoryFetchReduce,
  memoryKey,
  memoryStatusFor,
  type MemoryFetch,
} from "./memoriaModel";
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
const run = (actions: EditorAction[], from: EditorState = initialState()) => actions.reduce(reduce, from);
const loadedState = () =>
  run([{ type: "load/start", agentId: "user:demo", requestId: 1 }, { type: "load/ok", doc: doc(), requestId: 1 }]);
const mem = (hash: string, texts: string[]): MemoryOut => ({
  lessons: texts.map((t, i) => ({ id: `b${i + 1}`, text: t, round: null, active: true })),
  block_hash: "bh", hash, warnings: [],
});

describe("refreshing text", () => {
  it("uses the exact visible reason", () => expect(MSG.memoriaRefreshing).toBe("Actualizando las lecciones…"));
  it("uses the exact retry text for the equal-hash 409", () =>
    expect(MSG.memoriaRetryLater).toBe("Las lecciones se están actualizando; inténtalo de nuevo."));
});

describe("canRemove with the memory status", () => {
  it("refuses while loading or refreshing, with the reason", () => {
    for (const st of ["loading", "refreshing"] as const) {
      expect(canRemove(loadedState(), false, st)).toEqual({ ok: false, reason: "Actualizando las lecciones…" });
    }
  });
  it("refuses on error and allows when ready", () => {
    expect(canRemove(loadedState(), false, "error").ok).toBe(false);
    expect(canRemove(loadedState(), false, "ready")).toEqual({ ok: true });
  });
  it("read-only still hides, whatever the status", () => {
    const ro = run([{ type: "load/start", agentId: "u", requestId: 1 }, { type: "load/ok", doc: doc({ editable: false, read_only_reason: "x" }), requestId: 1 }]);
    expect(canRemove(ro, false, "refreshing")).toEqual({ ok: false, hidden: true });
  });
});

describe("classifyMemoryConflict", () => {
  it("is external when the server reports a different newer hash", () => {
    expect(classifyMemoryConflict("sent", { current_hash: "other" })).toBe("external");
  });
  it("is refresh when the hash equals the one sent", () => {
    expect(classifyMemoryConflict("sent", { current_hash: "sent" })).toBe("refresh");
  });
  it("is refresh when there is no hash or it is not a string", () => {
    expect(classifyMemoryConflict("sent", {})).toBe("refresh");
    expect(classifyMemoryConflict("sent", { current_hash: 5 })).toBe("refresh");
    expect(classifyMemoryConflict("sent", { current_hash: "" })).toBe("refresh");
  });
});

describe("memory fetch state", () => {
  const k0 = memoryKey(0, "h1", "", 0);
  const ready = (m: MemoryOut, key = k0, seq = 1): MemoryFetch => ({ agentId: "user:demo", key, seq, memory: m, status: "ready" });

  it("first start is loading with no list", () => {
    const s = memoryFetchReduce(initialMemoryFetch, { type: "start", agentId: "user:demo", key: k0, seq: 1 });
    expect(s).toMatchObject({ status: "loading", memory: null, seq: 1 });
  });
  it("a refetch for a loaded agent keeps the list and is refreshing", () => {
    const m = mem("H", ["a"]);
    const s = memoryFetchReduce(ready(m), { type: "start", agentId: "user:demo", key: "k1", seq: 2 });
    expect(s).toMatchObject({ status: "refreshing", memory: m, key: "k1", seq: 2 });
  });
  it("another agent starts from loading", () => {
    const s = memoryFetchReduce(ready(mem("H", ["a"])), { type: "start", agentId: "user:other", key: "k", seq: 2 });
    expect(s).toMatchObject({ status: "loading", memory: null });
  });
  it("drops a stale response (old generation) and one for another agent", () => {
    const refreshing = memoryFetchReduce(ready(mem("H", ["a"])), { type: "start", agentId: "user:demo", key: "k1", seq: 3 });
    expect(memoryFetchReduce(refreshing, { type: "ok", agentId: "user:demo", seq: 2, memory: mem("OLD", []) })).toBe(refreshing);
    expect(memoryFetchReduce(refreshing, { type: "ok", agentId: "user:x", seq: 3, memory: mem("OLD", []) })).toBe(refreshing);
    expect(memoryFetchReduce(refreshing, { type: "error", agentId: "user:demo", seq: 2, message: "m" })).toBe(refreshing);
  });
  it("the current response makes it ready; an error drops the list", () => {
    const refreshing = memoryFetchReduce(ready(mem("H", ["a"])), { type: "start", agentId: "user:demo", key: "k1", seq: 3 });
    const m = mem("NEW", ["b"]);
    expect(memoryFetchReduce(refreshing, { type: "ok", agentId: "user:demo", seq: 3, memory: m })).toMatchObject({ status: "ready", memory: m });
    expect(memoryFetchReduce(refreshing, { type: "error", agentId: "user:demo", seq: 3, message: "boom" })).toMatchObject({ status: "error", memory: null, message: "boom" });
  });
  it("memoryStatusFor derives refreshing when the data key moved on", () => {
    const s = ready(mem("H", ["a"]));
    expect(memoryStatusFor(s, "user:demo", k0)).toBe("ready");
    expect(memoryStatusFor(s, "user:demo", memoryKey(1, "h1", "", 0))).toBe("refreshing");
    expect(memoryStatusFor(s, "user:demo", memoryKey(0, "h2", "", 0))).toBe("refreshing");
    expect(memoryStatusFor(s, "user:other", k0)).toBe("loading");
  });
});

describe("the removal sequence around a refetch", () => {
  it("remove A, then B before the refetch resolves is refused; after it resolves B uses the NEW hash", async () => {
    const store = createEditorStore(loadedState());
    const m0 = mem("HASH0", ["A", "B"]);
    const deps = {
      putMemory: vi.fn(async (_id: string, _req: unknown) => ({ hash: "HASH1", version_id: "v" })),
      getAgent: vi.fn(async (_id: string) => doc({ hash: "h2" })),
    };
    let fetchState = memoryFetchReduce(initialMemoryFetch, { type: "start", agentId: "user:demo", key: memoryKey(0, "h1", "", 0), seq: 1 });
    fetchState = memoryFetchReduce(fetchState, { type: "ok", agentId: "user:demo", seq: 1, memory: m0 });
    const status = () => memoryStatusFor(fetchState, "user:demo", memoryKey(1, store.getState().baseHash ?? "", "", 0));

    // The editor starts on dataRevision 0; after the removal the container bumps it to 1.
    const first = await runRemoveLesson(store.dispatch, deps, store.getState, m0, 0, false, "ready");
    expect(first).toEqual({ status: "done", reloaded: true });
    expect(deps.putMemory).toHaveBeenCalledTimes(1);
    expect(deps.putMemory).toHaveBeenLastCalledWith("user:demo", { base_hash: "HASH0", lessons: [{ text: "B", active: true }] });

    // Refetch not answered yet: the UI state is refreshing, the gate and the helper both refuse.
    expect(status()).toBe("refreshing");
    expect(canRemove(store.getState(), false, status())).toEqual({ ok: false, reason: MSG.memoriaRefreshing });
    const second = await runRemoveLesson(store.dispatch, deps, store.getState, m0, 0, false, status());
    expect(second).toEqual({ status: "aborted", reason: "blocked" });
    expect(deps.putMemory).toHaveBeenCalledTimes(1);

    // A stale answer (old generation) is dropped, the current one makes B removable with the new hash.
    const start = memoryFetchReduce(fetchState, { type: "start", agentId: "user:demo", key: memoryKey(1, store.getState().baseHash ?? "", "", 0), seq: 2 });
    fetchState = memoryFetchReduce(start, { type: "ok", agentId: "user:demo", seq: 1, memory: m0 });
    expect(fetchState).toBe(start);
    const m1 = mem("HASH1", ["B"]);
    fetchState = memoryFetchReduce(fetchState, { type: "ok", agentId: "user:demo", seq: 2, memory: m1 });
    expect(status()).toBe("ready");
    const third = await runRemoveLesson(store.dispatch, deps, store.getState, fetchState.memory!, 0, false, status());
    expect(third.status).toBe("done");
    expect(deps.putMemory).toHaveBeenCalledTimes(2);
    expect(deps.putMemory).toHaveBeenLastCalledWith("user:demo", { base_hash: "HASH1", lessons: [] });
  });

  it("refuses when the memory state is not ready, with no API call", async () => {
    for (const st of ["loading", "refreshing", "error"] as const) {
      const store = createEditorStore(loadedState());
      const deps = { putMemory: vi.fn(), getAgent: vi.fn() };
      const r = await runRemoveLesson(store.dispatch, deps, store.getState, mem("H", ["A"]), 0, false, st);
      expect(r).toEqual({ status: "aborted", reason: "blocked" });
      expect(deps.putMemory).not.toHaveBeenCalled();
    }
  });

  it("a 409 whose current_hash equals the sent hash asks for a refresh and shows no banner", async () => {
    const store = createEditorStore(loadedState());
    const deps = {
      putMemory: vi.fn(async (): Promise<{ hash: string; version_id: string }> => {
        throw new StudioError(409, "conflict", "m", { current_hash: "HASH0" });
      }),
      getAgent: vi.fn(),
    };
    const r = await runRemoveLesson(store.dispatch, deps, store.getState, mem("HASH0", ["A"]), 0, false, "ready");
    expect(r).toEqual({ status: "refresh" });
    expect(store.getState().external).toBeNull();
  });

  it("a 409 with no hash asks for a refresh; a distinct hash is still external", async () => {
    const mk = (details: Record<string, unknown>) => ({
      putMemory: vi.fn(async (): Promise<{ hash: string; version_id: string }> => {
        throw new StudioError(409, "conflict", "m", details);
      }),
      getAgent: vi.fn(),
    });
    const s1 = createEditorStore(loadedState());
    expect(await runRemoveLesson(s1.dispatch, mk({}), s1.getState, mem("HASH0", ["A"]), 0, false, "ready")).toEqual({ status: "refresh" });
    const s2 = createEditorStore(loadedState());
    expect(await runRemoveLesson(s2.dispatch, mk({ current_hash: "NEWER" }), s2.getState, mem("HASH0", ["A"]), 0, false, "ready")).toEqual({ status: "conflict" });
    expect(s2.getState().external).toEqual({ currentHash: "NEWER" });
  });
});
