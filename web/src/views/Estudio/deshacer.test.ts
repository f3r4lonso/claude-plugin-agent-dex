import { describe, expect, it, vi } from "vitest";
import { runUndo, type UndoDeps } from "./deshacer";
import { createEditorStore } from "./estudioStore";
import { MSG } from "./mensajes";
import { StudioError, type AgentDocOut, type VersionMeta } from "./studioTypes";

function doc(over: Partial<AgentDocOut> = {}): AgentDocOut {
  return {
    id: "user:demo", scope: "user", editable: true, read_only_reason: null, display_path: "p", hash: "h1", mtime: 1,
    frontmatter: { name: "demo", description: "d", model: null, color: null, tools: ["Read"], skills: [], extra_keys: [] },
    body: "b", sections: [], managed_blocks: {}, warnings: [], ...over,
  };
}
const meta = (id: string): VersionMeta => ({ id, at: 1, source: "app", note: "", hash: "x", label: null, ref: null, size: 1 });

/** A store that has just saved: version v2 on disk hash h2, one edit applied. */
function savedStore() {
  const store = createEditorStore();
  store.dispatch({ type: "load/start", agentId: "user:demo", requestId: 1 });
  store.dispatch({ type: "load/ok", doc: doc(), requestId: 1 });
  store.dispatch({ type: "edit/body", body: "new" });
  store.dispatch({ type: "save/start", generation: 1 });
  store.dispatch({ type: "save/ok", result: { hash: "h2", version_id: "v2", agent_id: "user:demo" }, generation: 1 });
  return store;
}

function deps(over: Partial<UndoDeps> = {}): UndoDeps & { [k: string]: any } {
  return {
    listVersions: vi.fn().mockResolvedValue([meta("v2"), meta("v1")]),
    revertVersion: vi.fn().mockResolvedValue({ hash: "h3", version_id: "v3", agent_id: "user:demo" }),
    getAgent: vi.fn().mockResolvedValue(doc({ hash: "h3", body: "b" })),
    ...over,
  } as any;
}

describe("runUndo", () => {
  it("reverts to the version right before the saved one and reloads", async () => {
    const store = savedStore();
    const d = deps();
    const r = await runUndo(store.dispatch, d, store.getState);
    expect(r).toEqual({ status: "done", agentId: "user:demo", reloaded: true });
    expect(d.revertVersion).toHaveBeenCalledWith("user:demo", "v1", { base_hash: "h2", confirmed_risks: [] });
    expect(d.getAgent).toHaveBeenCalledWith("user:demo");
    expect(store.getState().baseHash).toBe("h3");
    expect(store.getState().phase).toBe("listo");
  });

  it("sends the confirmation and typed name when given", async () => {
    const store = savedStore();
    const d = deps();
    await runUndo(store.dispatch, d, store.getState, { confirmedRisks: ["tool:Bash"], typedName: "demo" });
    expect(d.revertVersion).toHaveBeenCalledWith("user:demo", "v1", {
      base_hash: "h2", confirmed_risks: ["tool:Bash"], typed_name: "demo",
    });
  });

  it("returns the risks of a 428 without touching the editor", async () => {
    const store = savedStore();
    const risks = [{ id: "tool:Bash", text: "t", level: "high" }];
    const d = deps({ revertVersion: vi.fn().mockRejectedValue(new StudioError(428, "confirmation_required", "m", { risks })) });
    const before = store.getState();
    const r = await runUndo(store.dispatch, d, store.getState);
    expect(r).toEqual({ status: "risks", risks });
    expect(store.getState()).toBe(before);
    expect(d.getAgent).not.toHaveBeenCalled();
  });

  it("on 409 reports the conflict and flags the external change", async () => {
    const store = savedStore();
    const d = deps({ revertVersion: vi.fn().mockRejectedValue(new StudioError(409, "conflict", "m", { current_hash: "h9" })) });
    const r = await runUndo(store.dispatch, d, store.getState);
    expect(r).toEqual({ status: "conflict", currentHash: "h9" });
    expect(store.getState().external).toEqual({ currentHash: "h9" });
    expect(store.getState().draft?.body).toBe("new");
  });

  it("returns none when there is no older version, without reverting", async () => {
    const store = savedStore();
    const d = deps({ listVersions: vi.fn().mockResolvedValue([meta("v2")]) });
    expect(await runUndo(store.dispatch, d, store.getState)).toEqual({ status: "none" });
    expect(d.revertVersion).not.toHaveBeenCalled();
  });

  it("maps a network error to a Spanish message", async () => {
    const store = savedStore();
    const d = deps({ listVersions: vi.fn().mockRejectedValue(new TypeError("down")) });
    expect(await runUndo(store.dispatch, d, store.getState)).toEqual({ status: "error", message: MSG.network });
    const d2 = deps({ revertVersion: vi.fn().mockRejectedValue(new TypeError("down")) });
    expect(await runUndo(store.dispatch, d2, store.getState)).toEqual({ status: "error", message: MSG.network });
  });

  it("is blocked without a saved version or with a dirty draft", async () => {
    const fresh = createEditorStore();
    const d = deps();
    expect(await runUndo(fresh.dispatch, d, fresh.getState)).toEqual({ status: "aborted", reason: "blocked" });
    const store = savedStore();
    store.dispatch({ type: "edit/body", body: "more" });
    expect(await runUndo(store.dispatch, d, store.getState)).toEqual({ status: "aborted", reason: "blocked" });
    expect(d.listVersions).not.toHaveBeenCalled();
  });

  it("aborts when the live state moved to another load while listing", async () => {
    const store = savedStore();
    let release!: (v: VersionMeta[]) => void;
    const d = deps({ listVersions: vi.fn(() => new Promise<VersionMeta[]>((res) => (release = res))) });
    const p = runUndo(store.dispatch, d, store.getState);
    store.dispatch({ type: "load/start", agentId: "user:other", requestId: 2 });
    release([meta("v2"), meta("v1")]);
    expect(await p).toEqual({ status: "aborted", reason: "stale" });
    expect(d.revertVersion).not.toHaveBeenCalled();
    expect(store.getState().agentId).toBe("user:other");
  });

  it("does not reload over an edit made while the revert ran", async () => {
    const store = savedStore();
    let release!: (v: any) => void;
    const d = deps({ revertVersion: vi.fn(() => new Promise<any>((res) => (release = res))) });
    const p = runUndo(store.dispatch, d, store.getState);
    await Promise.resolve();
    await Promise.resolve();
    store.dispatch({ type: "edit/body", body: "typed meanwhile" });
    release({ hash: "h3", version_id: "v3", agent_id: "user:demo" });
    expect(await p).toEqual({ status: "done", agentId: "user:demo", reloaded: false });
    expect(d.getAgent).not.toHaveBeenCalled();
    expect(store.getState().draft?.body).toBe("typed meanwhile");
  });

  it("follows a rename caused by the revert", async () => {
    const store = savedStore();
    const d = deps({
      revertVersion: vi.fn().mockResolvedValue({ hash: "h3", version_id: "v3", agent_id: "user:old-name" }),
      getAgent: vi.fn().mockResolvedValue(doc({ id: "user:old-name", hash: "h3" })),
    });
    const r = await runUndo(store.dispatch, d, store.getState);
    expect(r).toEqual({ status: "done", agentId: "user:old-name", reloaded: true });
    expect(d.getAgent).toHaveBeenCalledWith("user:old-name");
    expect(store.getState().agentId).toBe("user:old-name");
  });
});
