import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Avisos, type AvisosProps } from "./Avisos";
import { runUndo } from "./deshacer";
import { closedPanel, panelReduce } from "./diffPanelState";
import { createEditorStore } from "./estudioStore";
import { MSG, compareAria, compareTitle, revertAria } from "./mensajes";
import { runRevert } from "./revertir";
import { LabelEditor, Versiones, type VersionesProps } from "./Versiones";
import { formatAbsolute, revertTarget } from "./versionesModel";
import { VerCambios } from "./VerCambios";
import type { AgentDocOut, VersionMeta } from "./studioTypes";

const NOW = 1_800_000_000;
const v = (id: string, over: Partial<VersionMeta> = {}): VersionMeta => ({
  id, at: NOW - 300, source: "studio", note: "", hash: `hash${id}00000000`, label: null, ref: null, size: 1536, ...over,
});
const list = [
  v("c", { note: "Guardado desde el Estudio", label: "Estable" }),
  v("b", { at: NOW - 90000, source: "external" }),
  v("a", { at: NOW - 3 * 86400, source: "gym" }),
];
const base: VersionesProps = {
  versions: list, status: "ready", currentHash: list[0]!.hash, isDirty: false, readOnly: false, now: NOW,
  onCompare: () => {}, onRevert: () => {}, onLabel: async () => null, onRetry: () => {},
};
const render = (over: Partial<VersionesProps> = {}) => renderToStaticMarkup(createElement(Versiones, { ...base, ...over }));
const count = (html: string, text: string) => html.split(text).length - 1;

describe("Versiones list", () => {
  it("renders a list with relative time, source, note, label, size and short hash", () => {
    const html = render();
    expect(html).toContain("<ul");
    expect(count(html, "<li")).toBe(3);
    expect(html).toContain("hace 5 min");
    expect(html).toContain("ayer");
    expect(html).toContain("hace 3 días");
    expect(html).toContain("Estudio");
    expect(html).toContain("Fuera de la app");
    expect(html).toContain("Memoria del agente");
    expect(html).toContain("Guardado desde el Estudio");
    expect(html).toContain("Marcada: Estable");
    expect(html).toContain("1,5 KB");
    expect(html).toContain("<code");
    expect(html).toContain("hashc000");
    expect(html).toContain(`title="${formatAbsolute(list[0]!.at)}"`);
  });

  it("shows the current badge as text on exactly one row", () => {
    const html = render();
    expect(count(html, MSG.versionsCurrent)).toBe(1);
  });

  it("never mentions unbuilt features", () => {
    const html = render();
    for (const w of ["Gimnasio", "Creador", "exportar", "generación", "buscador"]) expect(html).not.toContain(w);
  });

  it("labels each action with the version date", () => {
    const html = render();
    const when = formatAbsolute(list[1]!.at);
    expect(html).toContain(`aria-label="${compareAria(when)}"`);
    expect(html).toContain(`aria-label="${revertAria(when)}"`);
  });

  it("disables revert on the current row with its reason, visibly", () => {
    const html = render();
    const when = formatAbsolute(list[0]!.at);
    const tag = [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(revertAria(when)))!;
    expect(tag).toContain('aria-disabled="true"');
    expect(html).toContain(MSG.revertBlockedCurrent);
  });

  it("keeps revert enabled on older rows of a clean agent", () => {
    const html = render();
    const when = formatAbsolute(list[1]!.at);
    const tag = [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(revertAria(when)))!;
    expect(tag).not.toContain("aria-disabled");
  });

  it("disables revert with the dirty reason while the draft is dirty", () => {
    const html = render({ isDirty: true });
    expect(html).toContain(MSG.revertBlockedDirty);
    const when = formatAbsolute(list[1]!.at);
    const tag = [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(revertAria(when)))!;
    expect(tag).toContain('aria-disabled="true"');
    expect(tag).toContain("aria-describedby=");
  });

  it("hides revert entirely when read-only but keeps compare", () => {
    const html = render({ readOnly: true });
    expect(html).not.toContain(MSG.versionsRevert);
    expect(html).not.toContain(MSG.revertBlockedDirty);
    expect(html).toContain(MSG.versionsCompare);
  });

  it("has a Marcar button per row", () => {
    expect(count(render(), `>${MSG.versionsMark}<`)).toBe(3);
  });
});

describe("Versiones states", () => {
  it("shows the empty state", () => {
    expect(render({ versions: [] })).toContain("Aún no hay versiones. Se crean al guardar.");
  });
  it("shows a loading status", () => {
    const html = render({ versions: null, status: "loading" });
    expect(html).toContain('role="status"');
    expect(html).toContain(MSG.versionsLoading);
  });
  it("shows the error with Reintentar", () => {
    const html = render({ versions: null, status: "error", errorMessage: "No se pudo conectar." });
    expect(html).toContain('role="alert"');
    expect(html).toContain("No se pudo conectar.");
    expect(html).toContain(MSG.retry);
  });
});

describe("LabelEditor", () => {
  const props = { value: "Estable", busy: false, error: null, idPrefix: "x", onSave: () => {}, onRemove: () => {}, onCancel: () => {} };
  it("has a real label, a limited input with counter and both actions", () => {
    const html = renderToStaticMarkup(createElement(LabelEditor, props));
    expect(html).toContain("<label");
    expect(html).toContain(MSG.labelFieldLabel);
    expect(html).toContain('maxLength="60"');
    expect(html).toContain('value="Estable"');
    expect(html).toContain("7/60");
    expect(html).toContain(MSG.labelSave);
    expect(html).toContain(MSG.labelRemove);
    expect(html).toContain("<form");
  });
  it("offers no removal when there is no label yet", () => {
    const html = renderToStaticMarkup(createElement(LabelEditor, { ...props, value: null }));
    expect(html).not.toContain(MSG.labelRemove);
    expect(html).toContain("0/60");
  });
  it("shows a save error as an alert", () => {
    const html = renderToStaticMarkup(createElement(LabelEditor, { ...props, error: "No se pudo guardar." }));
    expect(html).toContain('role="alert"');
    expect(html).toContain("No se pudo guardar.");
  });
});

describe("compare panel", () => {
  it("keeps the custom title through loading and ok, and drops it on close", () => {
    const title = compareTitle("1 ene 2027");
    let s = panelReduce(closedPanel, { type: "start", title, intro: MSG.compareIntro });
    expect(s).toMatchObject({ open: true, status: "loading", title, intro: MSG.compareIntro });
    s = panelReduce(s, { type: "ok", diff: { changes: [], hunks: [], risks: [], needs_confirmation: false } });
    expect(s.title).toBe(title);
    expect(panelReduce(s, { type: "close" })).toEqual(closedPanel);
    expect(panelReduce(s, { type: "start" }).title).toBeUndefined();
  });
  it("renders the version title in the dialog", () => {
    const title = compareTitle("1 ene 2027");
    const html = renderToStaticMarkup(
      createElement(VerCambios, { panel: { open: true, status: "loading", title, intro: MSG.compareIntro }, onRetry: () => {}, onClose: () => {} }),
    );
    expect(html).toContain("Cambios respecto a la versión del 1 ene 2027");
  });
  it("keeps the unsaved-changes title by default", () => {
    const html = renderToStaticMarkup(
      createElement(VerCambios, { panel: { open: true, status: "loading" }, onRetry: () => {}, onClose: () => {} }),
    );
    expect(html).toContain(MSG.diffTitle);
  });
});

describe("notices of the revert", () => {
  const noop = () => {};
  const props = (notice: AvisosProps["notice"], state: AvisosProps["state"]): AvisosProps => ({
    state, notice, invalidAttempt: null, copyStatus: null, undoBusy: false,
    onLoadNew: noop, onViewDiff: noop, onKeepMine: noop, onRetryLocked: noop, onDismissAlert: noop,
    onDismissExternal: noop, onUndo: noop, onDismissNotice: noop, onCopy: noop, onDismissRescued: noop,
  });
  const store = () => {
    const s = createEditorStore();
    s.dispatch({ type: "load/start", agentId: "user:demo", requestId: 1 });
    s.dispatch({ type: "load/ok", doc: doc(), requestId: 1 });
    return s.getState();
  };
  it("shows Versión restaurada. as a status", () => {
    const st = store();
    const html = renderToStaticMarkup(createElement(Avisos, props({ kind: "restored", version: st.draftVersion }, st)));
    expect(html).toContain("Versión restaurada.");
    expect(html).toContain('role="status"');
  });
  it("shows a revert error as an alert", () => {
    const st = store();
    const html = renderToStaticMarkup(
      createElement(Avisos, props({ kind: "revert-error", version: st.draftVersion, text: MSG.revertConflict }, st)),
    );
    expect(html).toContain(MSG.revertConflict);
    expect(html).toContain('role="alert"');
  });
});

function doc(over: Partial<AgentDocOut> = {}): AgentDocOut {
  return {
    id: "user:demo", scope: "user", editable: true, read_only_reason: null, display_path: "p", hash: "hashc00000000", mtime: 1,
    frontmatter: { name: "demo", description: "d", model: null, color: null, tools: ["Read"], skills: [], extra_keys: [] },
    body: "now", sections: [], managed_blocks: {}, warnings: [], ...over,
  };
}

describe("revert flow end to end (real reducer and store, fake API)", () => {
  it("revert row -> runRevert sends base_hash of the loaded file and reloads", async () => {
    const store = createEditorStore();
    store.dispatch({ type: "load/start", agentId: "user:demo", requestId: 1 });
    store.dispatch({ type: "load/ok", doc: doc(), requestId: 1 });
    const s0 = store.getState();
    expect(revertTarget(list, "a", s0.baseHash!, false, false)).toEqual({ ok: true, versionId: "a" });
    const d = {
      revertVersion: vi.fn().mockResolvedValue({ hash: "hashnew", version_id: "n1", agent_id: "user:demo" }),
      getAgent: vi.fn().mockResolvedValue(doc({ hash: "hashnew", body: "old text" })),
    };
    const r = await runRevert(store.dispatch, d, store.getState, "a");
    expect(r).toEqual({ status: "done", agentId: "user:demo", reloaded: true });
    expect(d.revertVersion).toHaveBeenCalledWith("user:demo", "a", { base_hash: "hashc00000000", confirmed_risks: [] });
    expect(store.getState().baseHash).toBe("hashnew");
    expect(store.getState().draft?.body).toBe("old text");
  });

  it("Deshacer after a save is the same revert call as choosing the previous version", async () => {
    const mk = () => {
      const store = createEditorStore();
      store.dispatch({ type: "load/start", agentId: "user:demo", requestId: 1 });
      store.dispatch({ type: "load/ok", doc: doc({ hash: "h1" }), requestId: 1 });
      store.dispatch({ type: "edit/body", body: "edited" });
      store.dispatch({ type: "save/start", generation: 1 });
      store.dispatch({ type: "save/ok", result: { hash: "h2", version_id: "b", agent_id: "user:demo" }, generation: 1 });
      return store;
    };
    const fakeRevert = () => vi.fn().mockResolvedValue({ hash: "h3", version_id: "n", agent_id: "user:demo" });
    const getAgent = vi.fn().mockResolvedValue(doc({ hash: "h3" }));
    const undoStore = mk();
    const undoRevert = fakeRevert();
    await runUndo(undoStore.dispatch, { listVersions: async () => [v("b"), v("a")], revertVersion: undoRevert, getAgent }, undoStore.getState);
    const revStore = mk();
    const manualRevert = fakeRevert();
    await runRevert(revStore.dispatch, { revertVersion: manualRevert, getAgent }, revStore.getState, "a");
    expect(undoRevert.mock.calls).toEqual(manualRevert.mock.calls);
    expect(manualRevert).toHaveBeenCalledWith("user:demo", "a", { base_hash: "h2", confirmed_risks: [] });
  });
});
