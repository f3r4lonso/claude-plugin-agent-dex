import { describe, expect, it, vi } from "vitest";
import { confirmationKey } from "./probarModel";
import {
  createProbarStore,
  initialProbarState,
  probarReduce,
  runFinish,
  runLeave,
  runNewTest,
  runStart,
  type ProbarAction,
  type ProbarDeps,
  type ProbarState,
} from "./probarState";
import { StudioError, type Draft, type TestSessionOut } from "./studioTypes";
import { PROBAR } from "./mensajes";

const DRAFT: Draft = { frontmatter: { name: "revisor", description: "d", model: null, tools: ["Read"] }, body: "B" };
const OUT: TestSessionOut = { session_id: "s1", max_budget_usd: 0.25, max_turns: 5, tools: ["Read"], draft: true, model: "haiku" };
const snap = () => ({ draft: DRAFT, dirty: true });

/** What the container does after every render: tell the store which inputs the card shows. */
function sync(store: ReturnType<typeof createProbarStore>, draft: Draft = DRAFT) {
  store.dispatch({ type: "key", key: confirmationKey(store.getState().form, draft, null) });
}

function ready(store = createProbarStore(), agent = "revisor") {
  store.dispatch({ type: "open", agentId: agent });
  store.dispatch({ type: "edit", field: "prompt", value: "Hola" });
  store.dispatch({ type: "edit", field: "confirmed", value: true });
  sync(store);
  return store;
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

type Spy = { startTestSession: ReturnType<typeof vi.fn>; closeSession: ReturnType<typeof vi.fn> };
function deps(over: Partial<Spy> = {}): ProbarDeps & Spy {
  return {
    startTestSession: vi.fn(async () => OUT),
    closeSession: vi.fn(async () => undefined),
    ...over,
  } as ProbarDeps & Spy;
}

describe("probarReduce", () => {
  it("opens into confirming for an agent, once", () => {
    const s0 = initialProbarState();
    expect(s0.phase).toBe("idle");
    const s1 = probarReduce(s0, { type: "open", agentId: "a" });
    expect(s1).toMatchObject({ phase: "confirming", agentId: "a" });
    expect(probarReduce(s1, { type: "open", agentId: "a" })).toBe(s1);
  });
  it("edits only while confirming or after an error", () => {
    const s0 = initialProbarState();
    expect(probarReduce(s0, { type: "edit", field: "prompt", value: "x" })).toBe(s0);
    const s1 = probarReduce(s0, { type: "open", agentId: "a" });
    expect(probarReduce(s1, { type: "edit", field: "prompt", value: "x" }).form.prompt).toBe("x");
  });
  it("is pure: does not mutate its input", () => {
    const s1 = probarReduce(initialProbarState(), { type: "open", agentId: "a" });
    const frozen = JSON.stringify(s1);
    probarReduce(s1, { type: "edit", field: "budget", value: "1" });
    expect(JSON.stringify(s1)).toBe(frozen);
  });
  it("start/begin needs a valid form (no ticked checkbox -> ignored)", () => {
    const s1 = probarReduce(initialProbarState(), { type: "open", agentId: "a" });
    const act: ProbarAction = { type: "start/begin", generation: s1.requestId, draftName: "n", draftDirty: false };
    expect(probarReduce(s1, act)).toBe(s1);
  });
  it("agent/change resets to idle and bumps the request id; same agent is a no-op", () => {
    const s = ready().getState();
    expect(probarReduce(s, { type: "agent/change", agentId: "revisor" })).toBe(s);
    const next = probarReduce(s, { type: "agent/change", agentId: "otro" });
    expect(next.phase).toBe("idle");
    expect(next.requestId).toBeGreaterThan(s.requestId);
    expect(next.form.prompt).toBe("");
    expect(next.form.confirmed).toBe(false);
  });
  it("ignores status of another session; an ended status closes a running test", () => {
    const store = ready();
    store.dispatch({ type: "start/begin", generation: store.getState().requestId, draftName: "revisor", draftDirty: true });
    store.dispatch({ type: "start/ok", generation: store.getState().requestId, response: OUT });
    const live = store.getState();
    expect(live.phase).toBe("running");
    expect(probarReduce(live, { type: "status", sessionId: "other", status: "done" })).toBe(live);
    expect(probarReduce(live, { type: "status", sessionId: "s1", status: "idle" })).toBe(live);
    expect(probarReduce(live, { type: "status", sessionId: "s1", status: "limit" }).phase).toBe("closed");
  });
});

describe("runStart", () => {
  it("never calls the API without the checkbox", async () => {
    const store = createProbarStore();
    store.dispatch({ type: "open", agentId: "revisor" });
    store.dispatch({ type: "edit", field: "prompt", value: "Hola" });
    const d = deps();
    expect(await runStart(store.dispatch, d, store.getState, snap)).toEqual({ aborted: "blocked" });
    expect(d.startTestSession).not.toHaveBeenCalled();
    expect(store.getState().phase).toBe("confirming");
  });
  it("never calls the API with an empty prompt or invalid limits", async () => {
    const store = ready();
    store.dispatch({ type: "edit", field: "prompt", value: "  " });
    const d = deps();
    expect((await runStart(store.dispatch, d, store.getState, snap)).aborted).toBe("blocked");
    store.dispatch({ type: "edit", field: "prompt", value: "ok" });
    store.dispatch({ type: "edit", field: "budget", value: "50" });
    expect((await runStart(store.dispatch, d, store.getState, snap)).aborted).toBe("blocked");
    expect(d.startTestSession).not.toHaveBeenCalled();
  });
  it("does nothing when the editor has no usable draft", async () => {
    const store = ready();
    const d = deps();
    expect(await runStart(store.dispatch, d, store.getState, () => null)).toEqual({ aborted: "blocked" });
    expect(d.startTestSession).not.toHaveBeenCalled();
  });
  it("success moves to running with the session id, limits and tools; sends the exact body", async () => {
    const store = ready();
    const d = deps();
    const r = await runStart(store.dispatch, d, store.getState, snap);
    expect(r).toEqual({ sessionId: "s1" });
    expect(d.startTestSession).toHaveBeenCalledTimes(1);
    expect(d.startTestSession).toHaveBeenCalledWith("revisor", {
      frontmatter: { name: "revisor", description: "d", model: null, tools: ["Read"] },
      body: "B",
      prompt: "Hola",
      max_budget_usd: 0.25,
      max_turns: 5,
      confirmed: true,
    });
    expect(store.getState()).toMatchObject({
      phase: "running",
      sessionId: "s1",
      limits: { budget: 0.25, turns: 5 },
      tools: ["Read"],
      model: "haiku",
      draftName: "revisor",
      draftDirty: true,
      error: null,
    });
  });
  it("a double click starts one test only", async () => {
    const store = ready();
    const gate = deferred<TestSessionOut>();
    const d = deps({ startTestSession: vi.fn(() => gate.promise) });
    const first = runStart(store.dispatch, d, store.getState, snap);
    const second = await runStart(store.dispatch, d, store.getState, snap);
    expect(second).toEqual({ aborted: "blocked" });
    expect(store.getState().phase).toBe("starting");
    gate.resolve(OUT);
    await first;
    expect(d.startTestSession).toHaveBeenCalledTimes(1);
    expect(store.getState().phase).toBe("running");
  });
  it("429 keeps the form and the message, and allows retrying", async () => {
    const store = ready();
    store.dispatch({ type: "edit", field: "budget", value: "1.5" });
    sync(store);
    store.dispatch({ type: "edit", field: "confirmed", value: true });
    const err = new StudioError(429, "too_many_tests", "Ya hay pruebas en curso. Espera a que terminen o ciérralas.");
    const d = deps({ startTestSession: vi.fn().mockRejectedValueOnce(err).mockResolvedValueOnce(OUT) });
    await runStart(store.dispatch, d, store.getState, snap);
    const s = store.getState();
    expect(s.phase).toBe("error");
    expect(s.error).toEqual({ message: err.message, hint: PROBAR.tooManyHint });
    expect(s.form).toEqual({ prompt: "Hola", budget: "1.5", turns: "5", confirmed: true });
    expect(s.sessionId).toBeNull();
    await runStart(store.dispatch, d, store.getState, snap);
    expect(store.getState()).toMatchObject({ phase: "running", error: null });
    expect(d.startTestSession).toHaveBeenCalledTimes(2);
  });
  it("422, 404 and network failures end in error with Spanish text and keep the form", async () => {
    for (const e of [new StudioError(422, "invalid", "Nombre no válido."), new StudioError(404, "not_found", "x"), new TypeError("fetch")]) {
      const store = ready();
      const d = deps({ startTestSession: vi.fn().mockRejectedValue(e) });
      await runStart(store.dispatch, d, store.getState, snap);
      expect(store.getState().phase).toBe("error");
      expect(store.getState().error?.message).toBeTruthy();
      expect(store.getState().form.prompt).toBe("Hola");
    }
  });
  it("drops the outcome after an agent switch and closes the orphan session", async () => {
    const store = ready();
    const gate = deferred<TestSessionOut>();
    const d = deps({ startTestSession: vi.fn(() => gate.promise) });
    const run = runStart(store.dispatch, d, store.getState, snap);
    store.dispatch({ type: "agent/change", agentId: "otro" });
    const before = store.getState();
    gate.resolve(OUT);
    expect(await run).toEqual({ aborted: "stale" });
    expect(store.getState()).toBe(before);
    expect(store.getState().phase).toBe("idle");
    expect(d.closeSession).toHaveBeenCalledWith("s1");
  });
  it("drops a late error after an agent switch", async () => {
    const store = ready();
    const gate = deferred<TestSessionOut>();
    const d = deps({ startTestSession: vi.fn(() => gate.promise) });
    const run = runStart(store.dispatch, d, store.getState, snap);
    store.dispatch({ type: "agent/change", agentId: "otro" });
    const before = store.getState();
    gate.reject(new TypeError("fetch"));
    await run;
    expect(store.getState()).toBe(before);
  });
  it("drops the outcome of an older request after leaving and reopening", async () => {
    const store = ready();
    const gate = deferred<TestSessionOut>();
    const d = deps({ startTestSession: vi.fn(() => gate.promise) });
    const run = runStart(store.dispatch, d, store.getState, snap);
    store.dispatch({ type: "leave" });
    store.dispatch({ type: "open", agentId: "revisor" });
    gate.resolve(OUT);
    await run;
    expect(store.getState().phase).toBe("confirming");
    expect(store.getState().sessionId).toBeNull();
  });
  it("a failing orphan close is swallowed", async () => {
    const store = ready();
    const gate = deferred<TestSessionOut>();
    const d = deps({ startTestSession: vi.fn(() => gate.promise), closeSession: vi.fn(() => Promise.reject(new Error("x"))) });
    const run = runStart(store.dispatch, d, store.getState, snap);
    store.dispatch({ type: "agent/change", agentId: "otro" });
    gate.resolve(OUT);
    await expect(run).resolves.toEqual({ aborted: "stale" });
  });
});

async function started(store = ready(), d = deps()): Promise<ProbarDeps & Spy> {
  await runStart(store.dispatch, d, store.getState, snap);
  return d;
}

describe("the tick follows what the card shows", () => {
  const ticked = () => ready().getState().form.confirmed;
  it("a changed key (model/tools) clears only the tick, keeping prompt and limits", () => {
    const store = ready();
    store.dispatch({ type: "edit", field: "budget", value: "1" });
    sync(store);
    store.dispatch({ type: "edit", field: "confirmed", value: true });
    expect(store.getState().form.confirmed).toBe(true);
    sync(store, { ...DRAFT, frontmatter: { ...DRAFT.frontmatter, model: "opus" } });
    expect(store.getState().form).toEqual({ prompt: "Hola", budget: "1", turns: "5", confirmed: false });
  });
  it("tick, close the panel, edit the draft, reopen: blocked until ticked again", async () => {
    const store = ready();
    const d = deps();
    // the panel is closed and the owner edits the model and tools; the container keeps syncing the key
    const edited: Draft = { frontmatter: { ...DRAFT.frontmatter, model: "opus", tools: ["Read", "Grep"] }, body: "B" };
    sync(store, edited);
    store.dispatch({ type: "reopen" });
    expect(store.getState().form.confirmed).toBe(false);
    expect(await runStart(store.dispatch, d, store.getState, () => ({ draft: edited, dirty: true }))).toEqual({ aborted: "blocked" });
    expect(d.startTestSession).not.toHaveBeenCalled();
  });
  it("even if the key sync did not run yet, runStart refuses a stale tick and clears it", async () => {
    const store = ready();
    const d = deps();
    const edited: Draft = { frontmatter: { ...DRAFT.frontmatter, model: "opus" }, body: "B" };
    expect(await runStart(store.dispatch, d, store.getState, () => ({ draft: edited, dirty: true }))).toEqual({ aborted: "blocked" });
    expect(d.startTestSession).not.toHaveBeenCalled();
    expect(store.getState().form.confirmed).toBe(false);
  });
  it("changing the cap or the turns after ticking blocks the start", async () => {
    for (const [field, value] of [["budget", "0.5"], ["turns", "6"]] as const) {
      const store = ready();
      store.dispatch({ type: "edit", field, value });
      expect(store.getState().form.confirmed).toBe(false);
      expect((await runStart(store.dispatch, deps(), store.getState, snap)).aborted).toBe("blocked");
    }
  });
  it("reopening the panel clears the tick; running or closed tests are untouched", () => {
    const store = ready();
    store.dispatch({ type: "reopen" });
    expect(store.getState().form.confirmed).toBe(false);
    const idle = createProbarStore();
    store.dispatch({ type: "reopen" });
    idle.dispatch({ type: "reopen" });
    expect(idle.getState().phase).toBe("idle");
  });
  it("unchanged inputs keep the tick while typing the prompt", () => {
    const store = ready();
    store.dispatch({ type: "edit", field: "prompt", value: "Hola, otra vez" });
    sync(store);
    sync(store);
    expect(store.getState().form.confirmed).toBe(true);
  });
  it("after a failed start the tick stays as it was", async () => {
    const store = ready();
    const d = deps({ startTestSession: vi.fn().mockRejectedValue(new TypeError("fetch")) });
    await runStart(store.dispatch, d, store.getState, snap);
    expect(store.getState().phase).toBe("error");
    expect(store.getState().form.confirmed).toBe(true);
    expect(ticked()).toBe(true);
  });
  it("a started test is not affected by later key changes", async () => {
    const store = ready();
    await runStart(store.dispatch, deps(), store.getState, snap);
    sync(store, { ...DRAFT, frontmatter: { ...DRAFT.frontmatter, model: "opus" } });
    expect(store.getState().phase).toBe("running");
  });
});

describe("nueva prueba, terminar and leaving", () => {
  it("nueva prueba closes the live test, returns to the form and asks for confirmation again", async () => {
    const store = ready();
    const d = await started(store);
    await runNewTest(store.dispatch, d, store.getState);
    expect(d.closeSession).toHaveBeenCalledWith("s1");
    const s = store.getState();
    expect(s.phase).toBe("confirming");
    expect(s.sessionId).toBeNull();
    expect(s.form).toEqual({ prompt: "Hola", budget: "0.25", turns: "5", confirmed: false });
    expect(await runStart(store.dispatch, d, store.getState, snap)).toEqual({ aborted: "blocked" });
  });
  it("nueva prueba after a closed test does not close again", async () => {
    const store = ready();
    const d = await started(store);
    await runFinish(store.dispatch, d, store.getState);
    expect(store.getState().phase).toBe("closed");
    expect(d.closeSession).toHaveBeenCalledTimes(1);
    await runNewTest(store.dispatch, d, store.getState);
    expect(d.closeSession).toHaveBeenCalledTimes(1);
    expect(store.getState().phase).toBe("confirming");
  });
  it("terminar closes once and keeps the session id for the transcript", async () => {
    const store = ready();
    const d = await started(store);
    await runFinish(store.dispatch, d, store.getState);
    await runFinish(store.dispatch, d, store.getState);
    expect(d.closeSession).toHaveBeenCalledTimes(1);
    expect(store.getState()).toMatchObject({ phase: "closed", sessionId: "s1" });
  });
  it("leaving closes a live test, ignoring failures, and resets", async () => {
    const store = ready();
    const d = await started(store, deps({ closeSession: vi.fn(() => Promise.reject(new Error("x"))) }));
    await expect(runLeave(store.dispatch, d, store.getState)).resolves.toBeUndefined();
    expect(d.closeSession).toHaveBeenCalledWith("s1");
    expect(store.getState().phase).toBe("idle");
  });
  it("leaving without a live test closes nothing", async () => {
    const store = ready();
    const d = deps();
    await runLeave(store.dispatch, d, store.getState);
    expect(d.closeSession).not.toHaveBeenCalled();
  });
});

describe("createProbarStore", () => {
  it("notifies only on real changes and unsubscribes", () => {
    const store = createProbarStore();
    const seen: ProbarState[] = [];
    const off = store.subscribe(() => seen.push(store.getState()));
    store.dispatch({ type: "open", agentId: "a" });
    store.dispatch({ type: "open", agentId: "a" });
    expect(seen).toHaveLength(1);
    off();
    store.dispatch({ type: "edit", field: "prompt", value: "x" });
    expect(seen).toHaveLength(1);
  });
});
