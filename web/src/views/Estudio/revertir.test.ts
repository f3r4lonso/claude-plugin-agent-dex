import { describe, expect, it, vi } from "vitest";
import { createEditorStore } from "./estudioStore";
import { MSG } from "./mensajes";
import { runRevert, type RevertDeps } from "./revertir";
import { StudioError, type AgentDocOut } from "./studioTypes";

function doc(over: Partial<AgentDocOut> = {}): AgentDocOut {
  return {
    id: "user:demo", scope: "user", editable: true, read_only_reason: null, display_path: "p", hash: "h1", mtime: 1,
    frontmatter: { name: "demo", description: "d", model: null, color: null, tools: ["Read"], skills: [], extra_keys: [] },
    body: "b", sections: [], managed_blocks: {}, warnings: [], ...over,
  };
}
function loadedStore(d: AgentDocOut = doc()) {
  const store = createEditorStore();
  store.dispatch({ type: "load/start", agentId: "user:demo", requestId: 1 });
  store.dispatch({ type: "load/ok", doc: d, requestId: 1 });
  return store;
}
function deps(over: Partial<RevertDeps> = {}): RevertDeps & { [k: string]: any } {
  return {
    revertVersion: vi.fn().mockResolvedValue({ hash: "h3", version_id: "v3", agent_id: "user:demo" }),
    getAgent: vi.fn().mockResolvedValue(doc({ hash: "h3", body: "restored" })),
    ...over,
  } as any;
}

describe("runRevert", () => {
  it("reverts to the chosen version with the base hash and reloads", async () => {
    const store = loadedStore();
    const d = deps();
    const r = await runRevert(store.dispatch, d, store.getState, "v1");
    expect(r).toEqual({ status: "done", agentId: "user:demo", reloaded: true });
    expect(d.revertVersion).toHaveBeenCalledWith("user:demo", "v1", { base_hash: "h1", confirmed_risks: [] });
    expect(d.getAgent).toHaveBeenCalledWith("user:demo");
    expect(store.getState().baseHash).toBe("h3");
    expect(store.getState().draft?.body).toBe("restored");
  });

  it("returns the risks of a 428 and leaves the editor untouched", async () => {
    const store = loadedStore();
    const risks = [{ id: "tool:Bash", text: "t", level: "high" }];
    const d = deps({ revertVersion: vi.fn().mockRejectedValue(new StudioError(428, "confirmation_required", "m", { risks })) });
    const before = store.getState();
    expect(await runRevert(store.dispatch, d, store.getState, "v1")).toEqual({ status: "risks", risks });
    expect(store.getState()).toBe(before);
    expect(d.getAgent).not.toHaveBeenCalled();
  });

  it("re-sends all ids and the typed name on the confirmed retry", async () => {
    const store = loadedStore();
    const d = deps();
    await runRevert(store.dispatch, d, store.getState, "v1", { confirmedRisks: ["tool:Bash", "tool:Write"], typedName: "demo" });
    expect(d.revertVersion).toHaveBeenCalledWith("user:demo", "v1", {
      base_hash: "h1", confirmed_risks: ["tool:Bash", "tool:Write"], typed_name: "demo",
    });
  });

  it("reports a 409 and flags the external change", async () => {
    const store = loadedStore();
    const d = deps({ revertVersion: vi.fn().mockRejectedValue(new StudioError(409, "conflict", "m", { current_hash: "h9" })) });
    expect(await runRevert(store.dispatch, d, store.getState, "v1")).toEqual({ status: "conflict", currentHash: "h9" });
    expect(store.getState().external).toEqual({ currentHash: "h9" });
    expect(MSG.revertConflict).not.toBe(MSG.conflictBanner);
    expect(MSG.revertConflict).toBe(
      "No se pudo revertir: el archivo cambió fuera de la app. Carga la versión nueva y vuelve a intentarlo.",
    );
  });

  it("maps 404 and network errors to Spanish messages", async () => {
    const store = loadedStore();
    const d404 = deps({ revertVersion: vi.fn().mockRejectedValue(new StudioError(404, "not_found", "m", {})) });
    const r = await runRevert(store.dispatch, d404, store.getState, "v1");
    expect(r.status).toBe("error");
    expect((r as any).message).toMatch(/No se encontr/);
    const dNet = deps({ revertVersion: vi.fn().mockRejectedValue(new TypeError("down")) });
    expect(await runRevert(store.dispatch, dNet, store.getState, "v1")).toEqual({ status: "error", message: MSG.network });
  });

  it("aborts silently when the load generation moved on", async () => {
    const store = loadedStore();
    let release!: (v: any) => void;
    const d = deps({ revertVersion: vi.fn(() => new Promise<any>((res) => (release = res))) });
    const p = runRevert(store.dispatch, d, store.getState, "v1");
    store.dispatch({ type: "load/start", agentId: "user:other", requestId: 2 });
    release({ hash: "h3", version_id: "v3", agent_id: "user:demo" });
    expect(await p).toEqual({ status: "aborted", reason: "stale" });
    expect(d.getAgent).not.toHaveBeenCalled();
    expect(store.getState().agentId).toBe("user:other");
  });

  it("aborts a stale rejection without side effects", async () => {
    const store = loadedStore();
    let fail!: (e: unknown) => void;
    const d = deps({ revertVersion: vi.fn(() => new Promise<any>((_, rej) => (fail = rej))) });
    const p = runRevert(store.dispatch, d, store.getState, "v1");
    store.dispatch({ type: "load/start", agentId: "user:other", requestId: 2 });
    fail(new StudioError(409, "conflict", "m", { current_hash: "h9" }));
    expect(await p).toEqual({ status: "aborted", reason: "stale" });
    expect(store.getState().external).toBeNull();
  });

  it("refuses a dirty draft before any API call", async () => {
    const store = loadedStore();
    store.dispatch({ type: "edit/body", body: "typed" });
    const d = deps();
    expect(await runRevert(store.dispatch, d, store.getState, "v1")).toEqual({ status: "aborted", reason: "blocked" });
    expect(d.revertVersion).not.toHaveBeenCalled();
  });

  it("refuses a read-only agent before any API call", async () => {
    const store = loadedStore(doc({ editable: false, read_only_reason: "plugin" }));
    expect(store.getState().phase).toBe("solo-lectura");
    const d = deps();
    expect(await runRevert(store.dispatch, d, store.getState, "v1")).toEqual({ status: "aborted", reason: "blocked" });
    expect(d.revertVersion).not.toHaveBeenCalled();
  });

  it("does not reload over an edit typed while the revert ran", async () => {
    const store = loadedStore();
    let release!: (v: any) => void;
    const d = deps({ revertVersion: vi.fn(() => new Promise<any>((res) => (release = res))) });
    const p = runRevert(store.dispatch, d, store.getState, "v1");
    store.dispatch({ type: "edit/body", body: "typed meanwhile" });
    release({ hash: "h3", version_id: "v3", agent_id: "user:demo" });
    expect(await p).toEqual({ status: "done", agentId: "user:demo", reloaded: false });
    expect(d.getAgent).not.toHaveBeenCalled();
  });

  it("follows a rename caused by the revert", async () => {
    const store = loadedStore();
    const d = deps({
      revertVersion: vi.fn().mockResolvedValue({ hash: "h3", version_id: "v3", agent_id: "user:old-name" }),
      getAgent: vi.fn().mockResolvedValue(doc({ id: "user:old-name", hash: "h3" })),
    });
    expect(await runRevert(store.dispatch, d, store.getState, "v1")).toEqual({ status: "done", agentId: "user:old-name", reloaded: true });
    expect(store.getState().agentId).toBe("user:old-name");
  });
});
