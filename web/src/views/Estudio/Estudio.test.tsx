import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ArchivoResultante } from "./ArchivoResultante";
import { EstudioScreen } from "./EstudioParts";
import { initialState, reduce, statusLabel, type EditorState } from "./estudioState";
import { MSG, TAB_LABELS, unsavedChanges } from "./mensajes";
import type { AgentDocOut } from "./studioTypes";

const doc: AgentDocOut = {
  id: "revisor",
  scope: "user",
  editable: true,
  read_only_reason: null,
  display_path: "~/.claude/agents/revisor.md",
  hash: "h",
  mtime: 1,
  frontmatter: { name: "Revisor", description: "d", model: null, color: null, tools: null, skills: [], extra_keys: [] },
  body: "Body text",
  sections: [],
  managed_blocks: {},
  warnings: [],
};

function loaded(over: Partial<AgentDocOut> = {}): EditorState {
  let s = reduce(initialState(), { type: "load/start", agentId: "revisor", requestId: 1 });
  s = reduce(s, { type: "load/ok", doc: { ...doc, ...over }, requestId: 1 });
  return s;
}

const noop = () => {};
function render(state: EditorState, extra: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(
    createElement(EstudioScreen, {
      state,
      agentId: "revisor",
      tab: 0,
      onTab: noop,
      onRetry: noop,
      onDiscard: noop,
      ...extra,
    }),
  );
}

describe("EstudioScreen states", () => {
  it("shows the loading skeleton with the loading text", () => {
    const html = render(initialState());
    expect(html).toContain(MSG.loading);
    expect(html).toMatch(/<div[^>]*role="status"[^>]*aria-busy="true"|<div[^>]*aria-busy="true"[^>]*role="status"/);
    expect(html).not.toContain('role="tablist"');
  });

  it("shows the error message with a Reintentar button", () => {
    const html = render({ ...initialState(), phase: "error", message: "No se pudo conectar con el servidor local." });
    expect(html).toContain("No se pudo conectar con el servidor local.");
    expect(html).toContain('role="alert"');
    expect(html).toMatch(/<button[^>]*>Reintentar<\/button>/);
  });

  it("shows the read-only banner with the exact reason, without a duplicate button by default", () => {
    const html = render(loaded({ editable: false, scope: "plugin", read_only_reason: MSG.readOnlyPlugin }));
    expect(html).toContain(MSG.readOnlyPlugin);
    expect(html).not.toContain(MSG.readOnlyPluginAction);
  });

  it("renders the duplicate button only when onDuplicate is provided", () => {
    const html = render(loaded({ editable: false, scope: "plugin", read_only_reason: MSG.readOnlyPlugin }), { onDuplicate: noop });
    expect(html).toMatch(/<button[^>]*>Duplicar para editar<\/button>/);
  });

  it("shows the header with name, scope, path and the status in a status region", () => {
    const html = render(loaded());
    expect(html).toContain("Revisor");
    expect(html).toContain("usuario");
    expect(html).toContain("~/.claude/agents/revisor.md");
    expect(html).toMatch(/<p[^>]*role="status"[^>]*>Sin cambios</);
    expect(statusLabel(loaded())).toBe(MSG.statusClean);
  });

  it("shows the unsaved-changes status label", () => {
    const s = reduce(loaded(), { type: "edit/field", key: "name", value: "Otro" });
    expect(render(s)).toContain(unsavedChanges(1));
  });
});

describe("editing view", () => {
  const html = render(loaded());

  it("has the seven tabs, first selected, in a tablist", () => {
    expect(html).toContain('role="tablist"');
    for (const label of TAB_LABELS) expect(html).toContain(label);
    const tabs = html.match(/<button[^>]*role="tab"[^>]*>/g) ?? [];
    expect(tabs).toHaveLength(7);
    expect(tabs[0]).toContain('aria-selected="true"');
    expect(tabs[0]).toContain('tabindex="0"');
    for (const t of tabs.slice(1)) {
      expect(t).toContain('aria-selected="false"');
      expect(t).toContain('tabindex="-1"');
    }
  });

  it("links the selected tab with its panel", () => {
    const tab = (html.match(/<button[^>]*role="tab"[^>]*>/) ?? [""])[0]!;
    const controls = /aria-controls="([^"]+)"/.exec(tab)![1]!;
    const tabId = /id="([^"]+)"/.exec(tab)![1]!;
    const panel = (html.match(new RegExp(`<[^>]*id="${controls}"[^>]*>`)) ?? [""])[0]!;
    expect(panel).toContain('role="tabpanel"');
    expect(panel).toContain(`aria-labelledby="${tabId}"`);
    expect(panel).toContain('tabindex="0"');
  });

  it("renders the file panel with its heading", () => {
    expect(html).toContain("El archivo resultante");
    expect(html).toContain("name: Revisor");
  });

  it("Guardar without a handler is aria-disabled with its reason as title and describedby text", () => {
    const btn = (html.match(/<button[^>]*>[^<]*Guardar<\/button>/) ?? [""])[0]!;
    expect(btn).toContain('aria-disabled="true"');
    expect(btn).not.toContain(" disabled");
    expect(btn).toContain('title="No hay cambios que guardar."');
    const target = /aria-describedby="([^"]+)"/.exec(btn)![1]!;
    expect(html).toMatch(new RegExp(`id="${target}"[^>]*>No hay cambios que guardar\.<`));
  });

  it("Descartar is aria-disabled with a reason when clean, and Ver cambios is absent without a handler", () => {
    const btn = (html.match(/<button[^>]*>[^<]*Descartar<\/button>/) ?? [""])[0]!;
    expect(btn).toContain('aria-disabled="true"');
    const target = /aria-describedby="([^"]+)"/.exec(btn)![1]!;
    expect(html).toMatch(new RegExp(`id="${target}"[^>]*>${MSG.noChangesToDiscard}<`));
    expect(html).not.toContain("Ver cambios");
  });

  it("Ver cambios appears when a handler is given and is aria-disabled while clean", () => {
    const h = render(loaded(), { onViewChanges: noop });
    const btn = (h.match(/<button[^>]*>[^<]*Ver cambios<\/button>/) ?? [""])[0]!;
    expect(btn).toContain('aria-disabled="true"');
    expect(h).toContain(MSG.noChangesToReview);
  });

  it("with changes and handlers every button is enabled", () => {
    const s = reduce(loaded(), { type: "edit/field", key: "name", value: "Otro" });
    const h = render(s, { onSave: noop, onViewChanges: noop });
    for (const label of ["Guardar", "Descartar", "Ver cambios"]) {
      const btn = (h.match(new RegExp(`<button[^>]*>[^<]*${label}</button>`)) ?? [""])[0]!;
      expect(btn).not.toBe("");
      expect(btn).not.toContain("aria-disabled");
      expect(btn).not.toContain("title=");
    }
  });

  it("Guardar stays aria-disabled with changes but no handler", () => {
    const s = reduce(loaded(), { type: "edit/field", key: "name", value: "Otro" });
    const btn = (render(s).match(/<button[^>]*>[^<]*Guardar<\/button>/) ?? [""])[0]!;
    expect(btn).toContain('aria-disabled="true"');
    expect(btn).toContain(`title="${MSG.saveUnavailable}"`);
  });

  it("notes that the file view is approximate until a rendered file arrives", () => {
    expect(html).toContain(MSG.fileApproximate);
    expect(html).toMatch(/role="region"[^>]*aria-describedby="estudio-archivo-note"|aria-describedby="estudio-archivo-note"[^>]*role="region"/);
    let s = loaded();
    s = reduce(s, {
      type: "validate/ok",
      result: { ok: true, errors: [], warnings: [], rendered_file: "RENDERED" },
      version: s.draftVersion,
      generation: 1,
    });
    const exact = render(s);
    expect(exact).not.toContain(MSG.fileApproximate);
    expect(exact).toContain("RENDERED");
  });

  it("does not offer Probar", () => {
    expect(html).not.toContain("Probar");
  });

  it("does not mention unbuilt features", () => {
    expect(html).not.toMatch(/Gimnasio|Creador|exportar|generaci/i);
  });
});

describe("ArchivoResultante", () => {
  it("is a labelled read-only region", () => {
    const html = renderToStaticMarkup(createElement(ArchivoResultante, { text: "a\nb" }));
    expect(html).toContain("El archivo resultante");
    expect(html).toContain(`aria-label="${MSG.resultingFileLabel}"`);
    expect(html).toContain("<pre");
  });

  it("marks changed lines with a text marker, not only color", () => {
    const html = renderToStaticMarkup(createElement(ArchivoResultante, { text: "a\nb\nc", changedLines: new Set([2]) }));
    expect(html).toContain(MSG.changedLine);
    expect(html.match(/line-changed/g)).toHaveLength(1);
  });

  it("shows the empty text when there is no content", () => {
    expect(renderToStaticMarkup(createElement(ArchivoResultante, { text: "" }))).toContain(MSG.resultingFileEmpty);
  });
});
