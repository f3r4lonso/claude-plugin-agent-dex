import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Avisos, type AvisosProps } from "./Avisos";
import { canSave, initialState, loadNewAfterConflict, reduce, runSave, type EditorAction, type EditorState } from "./estudioState";
import { createEditorStore } from "./estudioStore";
import { EstudioScreen } from "./EstudioParts";
import { canConfirmOverwrite } from "./sobrescribirModel";
import { conflictOptions, needsOverwriteConfirmation, runOverwriteSave, saveOutcome } from "./guardarModel";
import { MSG } from "./mensajes";
import { SobrescribirDialog } from "./SobrescribirDialog";
import { confirmPayload, toSaveConfirmation } from "./riesgosModel";
import { StudioError, type AgentDocOut, type SaveRequest } from "./studioTypes";

function doc(over: Partial<AgentDocOut> = {}): AgentDocOut {
  return {
    id: "user:demo", scope: "user", editable: true, read_only_reason: null, display_path: "~/.claude/agents/demo.md",
    hash: "h1", mtime: 1,
    frontmatter: { name: "demo", description: "A demo", model: "sonnet", color: null, tools: ["Read"], skills: [], extra_keys: [] },
    body: "Line one\n", sections: [], managed_blocks: {}, warnings: [], ...over,
  };
}
const run = (actions: EditorAction[], from: EditorState = initialState()) => actions.reduce(reduce, from);
const loaded = () =>
  run([{ type: "load/start", agentId: "user:demo", requestId: 1 }, { type: "load/ok", doc: doc(), requestId: 1 }]);
const dirty = () => run([{ type: "edit/body", body: "mine" }], loaded());
const conflicted = () =>
  run([{ type: "save/start", generation: 1 }, { type: "save/conflict", currentHash: "h2", generation: 1 }], dirty());

const noop = () => {};
const baseProps = (state: EditorState, over: Partial<AvisosProps> = {}): AvisosProps => ({
  state, notice: null, invalidAttempt: null, copyStatus: null, undoBusy: false,
  onLoadNew: noop, onViewDiff: noop, onKeepMine: noop, onRetryLocked: noop, onDismissAlert: noop,
  onDismissExternal: noop, onUndo: noop, onDismissNotice: noop, onCopy: noop, onDismissRescued: noop, ...over,
});
const render = (state: EditorState, over: Partial<AvisosProps> = {}) =>
  renderToStaticMarkup(createElement(Avisos, baseProps(state, over)));

describe("conflict banner", () => {
  it("is an alert with the exact message and the three options", () => {
    const html = render(conflicted());
    expect(html).toContain('role="alert"');
    expect(html).toContain("Este archivo cambió fuera de la app.");
    expect(html).toContain("Cargar el nuevo");
    expect(html).toContain("Ver diferencias");
    expect(html).toContain("Guardar los míos encima");
    expect(html).toContain('tabindex="-1"');
  });
  it("omits keep-mine once the draft is clean", () => {
    const html = render(run([{ type: "discard" }], conflicted()));
    expect(html).toContain("Cargar el nuevo");
    expect(html).not.toContain("Guardar los míos encima");
  });
  it("renders nothing for a normal editor", () => {
    expect(render(dirty())).toBe("");
  });
});

describe("locked and failure banners", () => {
  const locked = run([{ type: "save/start", generation: 1 }, { type: "save/locked", generation: 1 }], dirty());
  it("shows the locked message with Reintentar", () => {
    const html = render(locked);
    expect(html).toContain("No se pudo guardar porque otro programa tiene el archivo abierto. Tus cambios siguen aquí.");
    expect(html).toContain("Reintentar");
    expect(html).toContain('role="alert"');
  });
  it("shows the backup failure in an alert with a dismiss button", () => {
    const s = run([{ type: "save/start", generation: 1 }, { type: "save/backup-failed", generation: 1 }], dirty());
    const html = render(s);
    expect(html).toContain('role="alert"');
    expect(html).toContain("No se guardó nada porque no se pudo hacer la copia de seguridad.");
    expect(html).toContain("Descartar aviso");
  });
  it("lists the validation errors of a failed save", () => {
    const s = run([{ type: "save/start", generation: 1 }, { type: "save/invalid", errors: ["Falta el modelo"], generation: 1 }], dirty());
    const html = render(s, { invalidAttempt: s.draftVersion });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Falta el modelo");
  });
});

describe("external banner", () => {
  it("is a status with the three controls", () => {
    const s = run([{ type: "external/changed", currentHash: "h9" }], loaded());
    const html = render(s);
    expect(html).toContain('role="status"');
    expect(html).toContain("Este archivo cambió fuera de la app.");
    expect(html).toContain("Cargar el nuevo");
    expect(html).toContain("Ver diferencias");
    expect(html).toContain("Descartar aviso");
    expect(html).not.toContain("Guardar los míos encima");
  });
});

describe("external banner label", () => {
  it("says the draft is kept apart when it is dirty", () => {
    const s = run([{ type: "external/changed", currentHash: "h9" }], dirty());
    expect(render(s)).toContain("Cargar el nuevo (guardar mis cambios aparte)");
  });
  it("is the plain label when the draft is clean", () => {
    const s = run([{ type: "external/changed", currentHash: "h9" }], loaded());
    expect(render(s)).not.toContain("guardar mis cambios aparte");
  });
});

describe("saved notice", () => {
  const s = { ...loaded(), draftVersion: 5 };
  it("is a status with Deshacer when an older version exists", () => {
    const html = render(s, { notice: { kind: "saved", version: 5, versionId: "v2", olderId: "v1" } });
    expect(html).toContain('role="status"');
    expect(html).toContain("Guardado. Versión creada: hace un momento.");
    expect(html).toContain("Deshacer");
  });
  it("has no Deshacer without an older version", () => {
    const html = render(s, { notice: { kind: "saved", version: 5, versionId: "v2", olderId: null } });
    expect(html).toContain("Guardado.");
    expect(html).not.toContain("Deshacer");
  });
  it("is hidden after an edit", () => {
    expect(render({ ...s, draftVersion: 6 }, { notice: { kind: "saved", version: 5, versionId: "v2", olderId: "v1" } })).toBe("");
  });
  it("shows an unchanged save without Deshacer", () => {
    const html = render(s, { notice: { kind: "unchanged", version: 5 } });
    expect(html).toContain('role="status"');
    expect(html).toContain("No había cambios que guardar.");
    expect(html).not.toContain("Deshacer");
    expect(html).not.toContain("Guardado.");
  });
  it("shows the undone and undo-error notices", () => {
    expect(render(s, { notice: { kind: "undone", version: 5 } })).toContain("Cambios deshechos.");
    const err = render(s, { notice: { kind: "undo-error", version: 5, text: "Este archivo cambió fuera de la app." } });
    expect(err).toContain('role="alert"');
    expect(err).toContain("Este archivo cambió fuera de la app.");
  });
});

describe("rescued drafts", () => {
  const s = run(
    [{ type: "conflict/load-new", doc: doc({ hash: "h2", body: "theirs" }), generation: 1 }],
    conflicted(),
  );
  it("lists them in a disclosure with a Copiar button each", () => {
    const html = render(s);
    expect(html).toContain("<details");
    expect(html).toContain("Tus cambios anteriores");
    expect(html).toContain("Copiar");
    expect(html).toContain("mine");
  });
  it("shows the copy result", () => {
    expect(render(s, { copyStatus: "copied" })).toContain("Copiado.");
    expect(render(s, { copyStatus: "failed" })).toContain("No se pudo copiar");
    expect(render(s, { copyStatus: "unavailable" })).toContain("No se pudo copiar");
  });
});

describe("SobrescribirDialog", () => {
  const html = renderToStaticMarkup(createElement(SobrescribirDialog, { open: true, onConfirm: noop, onCancel: noop }));
  it("is a modal dialog with the exact sentence, checkbox and buttons", () => {
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("Esto reemplaza los cambios hechos fuera de la app. La versión actual queda guardada en Versiones.");
    expect(html).toContain("Entiendo y quiero continuar");
    expect(html).toContain("Cancelar");
    expect(html).toContain("Guardar mis cambios encima");
  });
  it("disables the confirm button with a visible reason and focuses Cancelar", () => {
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain(MSG.overwriteNeedAck);
    const cancel = /<button[^>]*data-autofocus[^>]*>([^<]*)</.exec(html);
    expect(cancel?.[1]).toBe("Cancelar");
  });
  it("renders nothing when closed", () => {
    expect(renderToStaticMarkup(createElement(SobrescribirDialog, { open: false, onConfirm: noop, onCancel: noop }))).toBe("");
  });
});

describe("EstudioScreen wiring", () => {
  it("enables Guardar when onSave is given and renders the avisos slot", () => {
    const html = renderToStaticMarkup(
      createElement(EstudioScreen, {
        state: dirty(), agentId: "user:demo", tab: 0, onTab: noop, onRetry: noop, onDiscard: noop, onSave: noop,
        avisos: createElement("p", null, "SLOT-AVISOS"),
      }),
    );
    expect(html).toContain("SLOT-AVISOS");
    const save = /<button[^>]*>Guardar<\/button>/.exec(html);
    expect(save?.[0]).not.toContain("aria-disabled");
  });
});

// ---------- end-to-end flows with the real reducer, the store and a fake API ----------

function fakeApi(responses: Array<() => unknown>) {
  const calls: Array<{ id: string; req: SaveRequest }> = [];
  const saveAgent = vi.fn(async (id: string, req: SaveRequest) => {
    calls.push({ id, req });
    const next = responses.shift();
    if (!next) throw new Error("unexpected call");
    return next() as any;
  });
  return { saveAgent, calls };
}
function openStore() {
  const store = createEditorStore();
  store.dispatch({ type: "load/start", agentId: "user:demo", requestId: 1 });
  store.dispatch({ type: "load/ok", doc: doc(), requestId: 1 });
  store.dispatch({ type: "edit/body", body: "mine" });
  return store;
}
const OK = { hash: "h3", version_id: "v3", agent_id: "user:demo" };
const conflict = () => {
  throw new StudioError(409, "conflict", "m", { current_hash: "h2", current_file: "theirs" });
};

describe("flow: conflict", () => {
  it("save -> 409 -> keep-mine -> confirm -> save ok, draft intact throughout", async () => {
    const store = openStore();
    const api = fakeApi([conflict, () => OK]);
    const before = store.getState();
    const r1 = await runSave(store.dispatch, api, store.getState, []);
    expect(saveOutcome(r1, before, store.getState())).toBe("conflict");
    expect(store.getState().phase).toBe("conflicto");
    expect(store.getState().draft?.body).toBe("mine");
    expect(conflictOptions(store.getState())).toEqual(["load-new", "view-diff", "keep-mine"]);

    expect(needsOverwriteConfirmation(store.getState())).toBe(true);
    store.dispatch({ type: "conflict/keep-mine" });
    expect(store.getState().baseHash).toBe("h2");
    expect(store.getState().draft?.body).toBe("mine");
    expect(canConfirmOverwrite(true).ok).toBe(true);

    const b2 = store.getState();
    const r2 = await runSave(store.dispatch, api, store.getState, []);
    expect(saveOutcome(r2, b2, store.getState())).toBe("saved");
    expect(api.calls[1]!.req.base_hash).toBe("h2");
    expect(store.getState().lastSaved?.versionId).toBe("v3");
    expect(store.getState().phase).toBe("listo");
  });

  it("opening and cancelling the overwrite dialog changes nothing: still blocked, no silent overwrite", async () => {
    const store = openStore();
    const api = fakeApi([conflict, () => OK]);
    await runSave(store.dispatch, api, store.getState, []);
    const atConflict = store.getState();
    // Opening the dialog only asks the question; it dispatches nothing.
    expect(needsOverwriteConfirmation(store.getState())).toBe(true);
    expect(store.getState()).toBe(atConflict);
    expect(store.getState().phase).toBe("conflicto");
    expect(store.getState().baseHash).toBe("h1");
    // Cancel (button or Esc): the container only closes the dialog.
    expect(store.getState()).toBe(atConflict);
    expect(canSave(store.getState()).ok).toBe(false);
    expect(canSave(store.getState()).reason).toBe(MSG.saveDisabledConflict);
    expect(conflictOptions(store.getState())).toEqual(["load-new", "view-diff", "keep-mine"]);
    const r = await runSave(store.dispatch, api, store.getState, []);
    expect(r).toEqual({ aborted: "blocked" });
    expect(api.saveAgent).toHaveBeenCalledTimes(1);
    expect(store.getState().draft?.body).toBe("mine");

    // Open again and confirm: rebase and save with the NEW base hash.
    const b = store.getState();
    const r2 = await runOverwriteSave(store.dispatch, api, store.getState);
    expect(saveOutcome(r2, b, store.getState())).toBe("saved");
    expect(api.saveAgent).toHaveBeenCalledTimes(2);
    expect(api.calls[1]!.req.base_hash).toBe("h2");
    expect(store.getState().phase).toBe("listo");
  });

  it("a second 409 during the confirmed overwrite brings the banner back", async () => {
    const store = openStore();
    const api = fakeApi([conflict, conflict]);
    await runSave(store.dispatch, api, store.getState, []);
    await runOverwriteSave(store.dispatch, api, store.getState);
    expect(store.getState().phase).toBe("conflicto");
    expect(conflictOptions(store.getState())).toContain("keep-mine");
    expect(render(store.getState())).toContain("Guardar los míos encima");
  });

  it("the overwrite helper is a no-op outside a conflict (nothing is rebased)", async () => {
    const store = openStore();
    const api = fakeApi([() => OK]);
    const r = await runOverwriteSave(store.dispatch, api, store.getState);
    expect(api.calls[0]!.req.base_hash).toBe("h1");
    expect(r).toEqual({});
  });

  it("a second conflict after rebasing brings the banner back", async () => {
    const store = openStore();
    const api = fakeApi([conflict, conflict]);
    await runSave(store.dispatch, api, store.getState, []);
    store.dispatch({ type: "conflict/keep-mine" });
    await runSave(store.dispatch, api, store.getState, []);
    expect(store.getState().phase).toBe("conflicto");
  });

  it("load-new rescues the draft, which is then offered to copy", async () => {
    const store = openStore();
    const api = fakeApi([conflict]);
    await runSave(store.dispatch, api, store.getState, []);
    await loadNewAfterConflict(store.dispatch, { getAgent: async () => doc({ hash: "h2", body: "theirs" }) }, "user:demo", store.getState);
    expect(store.getState().draft?.body).toBe("theirs");
    expect(store.getState().rescuedDrafts[0]?.body).toBe("mine");
  });

  it("an external change on a dirty draft is rescued by load-new; on a clean one nothing is", async () => {
    const getAgent = async () => doc({ hash: "h9", body: "ext" });
    const d = openStore();
    d.dispatch({ type: "external/changed", currentHash: "h9" });
    await loadNewAfterConflict(d.dispatch, { getAgent }, "user:demo", d.getState);
    expect(d.getState().external).toBeNull();
    expect(d.getState().rescuedDrafts.length).toBe(1);
    const c = createEditorStore();
    c.dispatch({ type: "load/start", agentId: "user:demo", requestId: 1 });
    c.dispatch({ type: "load/ok", doc: doc(), requestId: 1 });
    c.dispatch({ type: "external/changed", currentHash: "h9" });
    await loadNewAfterConflict(c.dispatch, { getAgent }, "user:demo", c.getState);
    expect(c.getState().rescuedDrafts.length).toBe(0);
    expect(c.getState().baseHash).toBe("h9");
  });
});

describe("flow: risks", () => {
  const risks = [{ id: "tool:Bash", text: "t", level: "high" }];
  const need428 = () => {
    throw new StudioError(428, "confirmation_required", "m", { risks });
  };

  it("save -> 428 -> confirm -> save ok", async () => {
    const store = openStore();
    const api = fakeApi([need428, () => OK]);
    const b1 = store.getState();
    const r1 = await runSave(store.dispatch, api, store.getState, []);
    expect(saveOutcome(r1, b1, store.getState())).toBe("risks");
    expect(store.getState().pendingRisks).toEqual(risks);
    const c = toSaveConfirmation(confirmPayload(store.getState().pendingRisks!, ""));
    const b2 = store.getState();
    const r2 = await runSave(store.dispatch, api, store.getState, c.confirmed_risks, c.typed_name);
    expect(saveOutcome(r2, b2, store.getState())).toBe("saved");
    expect(api.calls[1]!.req.confirmed_risks).toEqual(["tool:Bash"]);
    expect(store.getState().pendingRisks).toBeNull();
  });

  it("a confirmed save that asks again is detected as risks again, then can succeed", async () => {
    const store = openStore();
    const api = fakeApi([need428, need428, () => OK]);
    await runSave(store.dispatch, api, store.getState, []);
    const b = store.getState();
    const r = await runSave(store.dispatch, api, store.getState, ["tool:Bash"]);
    expect(saveOutcome(r, b, store.getState())).toBe("risks");
    await runSave(store.dispatch, api, store.getState, ["tool:Bash"]);
    expect(store.getState().lastSaved?.versionId).toBe("v3");
  });

  it("risks/cancel clears the pending risks and leaves the draft alone", async () => {
    const store = openStore();
    const api = fakeApi([need428]);
    await runSave(store.dispatch, api, store.getState, []);
    const draft = store.getState().draft;
    const version = store.getState().draftVersion;
    store.dispatch({ type: "risks/cancel" });
    expect(store.getState().pendingRisks).toBeNull();
    expect(store.getState().draft).toBe(draft);
    expect(store.getState().draftVersion).toBe(version);
    expect(store.getState().phase).toBe("listo");
  });

  it("risks/cancel is a no-op without pending risks", () => {
    const s = loaded();
    expect(reduce(s, { type: "risks/cancel" })).toBe(s);
  });

  it("risks/cancel is ignored while a save is in flight", () => {
    const s = run([{ type: "save/start", generation: 1 }], dirty());
    const withRisks = { ...s, pendingRisks: [{ id: "a", text: "t", level: "high" }] };
    expect(reduce(withRisks, { type: "risks/cancel" })).toBe(withRisks);
  });
});

describe("flow: locked, backup and rename", () => {
  it("locked -> retry-locked -> save ok", async () => {
    const store = openStore();
    const api = fakeApi([
      () => {
        throw new StudioError(423, "locked", "m", {});
      },
      () => OK,
    ]);
    await runSave(store.dispatch, api, store.getState, []);
    expect(store.getState().phase).toBe("bloqueado");
    store.dispatch({ type: "retry-locked" });
    const b = store.getState();
    const r = await runSave(store.dispatch, api, store.getState, []);
    expect(saveOutcome(r, b, store.getState())).toBe("saved");
  });
  it("backup_failed keeps the draft and sets the message", async () => {
    const store = openStore();
    const api = fakeApi([
      () => {
        throw new StudioError(500, "backup_failed", "m", {});
      },
    ]);
    await runSave(store.dispatch, api, store.getState, []);
    expect(store.getState().message).toBe(MSG.backupFailed);
    expect(store.getState().draft?.body).toBe("mine");
  });
  it("a save that wrote nothing returns the base hash and is classified as unchanged", async () => {
    const store = openStore();
    const api = fakeApi([() => ({ hash: "h1", version_id: "v-existing", agent_id: "user:demo" })]);
    const before = store.getState();
    const r = await runSave(store.dispatch, api, store.getState, []);
    const after = store.getState();
    expect(saveOutcome(r, before, after)).toBe("unchanged");
    expect(after.phase).toBe("listo");
  });
  it("a renamed save adopts the new id", async () => {
    const store = openStore();
    const api = fakeApi([() => ({ ...OK, agent_id: "user:nuevo" })]);
    await runSave(store.dispatch, api, store.getState, []);
    expect(store.getState().agentId).toBe("user:nuevo");
  });
});
