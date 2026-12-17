import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EstudioScreen } from "./EstudioParts";
import { initialState, reduce, type EditorState } from "./estudioState";
import { PROBAR, MSG } from "./mensajes";
import { ProbarPanel, type ProbarPanelProps } from "./Probar";
import { initialProbarState, probarReduce, type ProbarAction, type ProbarState } from "./probarState";
import type { AgentDocOut } from "./studioTypes";

const noop = () => {};

function build(actions: ProbarAction[]): ProbarState {
  return actions.reduce(probarReduce, initialProbarState());
}
const OPEN: ProbarAction = { type: "open", agentId: "revisor" };
const FILL: ProbarAction[] = [
  { type: "edit", field: "prompt", value: "Revisa esto" },
  { type: "edit", field: "confirmed", value: true },
];

function panel(state: ProbarState, extra: Partial<ProbarPanelProps> = {}): string {
  return renderToStaticMarkup(
    createElement(ProbarPanel, {
      open: true,
      state,
      model: null,
      tools: ["Read", "Glob", "Grep"],
      dirty: false,
      unavailable: null,
      cost: null,
      conversation: createElement("div", { id: "chat-slot" }, "chat"),
      onEdit: noop,
      onStart: noop,
      onClose: noop,
      onFinish: noop,
      onNewTest: noop,
      ...extra,
    }),
  );
}

describe("confirm card (step 1)", () => {
  const confirming = build([OPEN]);
  const html = panel(confirming);

  it("shows the exact fixed texts", () => {
    expect(html).toContain("Escribir archivos o ejecutar comandos pedirá tu permiso en la Bandeja.");
    expect(html).toContain("Empezar prueba");
    expect(html).toContain("Entiendo que esta prueba usa IA y puede costar hasta 0,25 USD.");
    expect(html).toContain(MSG.modelInherit);
  });
  it("does not render the conversation before confirming", () => {
    expect(html).not.toContain("chat-slot");
    expect(html).not.toContain(PROBAR.conversationLabel);
  });
  it("lists the effective tools", () => {
    expect(html).toContain("<li>Read</li>");
    expect(html).toContain("<li>Glob</li>");
    expect(html).toContain("<li>Grep</li>");
    expect(panel(confirming, { tools: [] })).toContain(PROBAR.toolsNone);
  });
  it("shows the predicted model with the server note", () => {
    const h = panel(confirming, { model: "sonnet" });
    expect(h).toContain("Modelo previsto");
    expect(h).toContain("sonnet");
    expect(h).toContain("El servidor puede usar otro modelo si tiene uno configurado.");
  });
  it("a model the server would ignore is shown as inherited, never verbatim", () => {
    for (const m of ["inherit", "Opus", "sonnet[1m]", "", null]) {
      const h = panel(confirming, { model: m });
      expect(h).toContain(MSG.modelInherit);
      if (m) expect(h).not.toContain(">" + m + "<");
    }
  });
  it("shows the cap decimals error inline with the field and blocks the start with it", () => {
    const s = build([OPEN, ...FILL, { type: "edit", field: "budget", value: "0.254" }]);
    const h = panel(s);
    expect(h).toContain('id="probar-budget-err"');
    expect(h).toMatch(/<span[^>]*id="probar-budget-err"[^>]*>El tope admite como máximo dos decimales\.<\/span>/);
    expect(h).toMatch(/aria-describedby="probar-budget-err"/);
    expect(h).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Empezar prueba<\/button>/);
    expect(h).toContain("hasta — USD");
  });
  it("the checkbox text follows the spend cap input", () => {
    const s = build([OPEN, { type: "edit", field: "budget", value: "1.5" }]);
    expect(panel(s)).toContain("puede costar hasta 1,50 USD.");
    expect(panel(s)).toContain("Tope: 1,50 USD · 5 turnos");
  });
  it("the cap and turns inputs carry the range and the defaults", () => {
    expect(html).toMatch(/<input[^>]*type="number"[^>]*min="0.01"[^>]*max="5"[^>]*value="0.25"/);
    expect(html).toMatch(/<input[^>]*type="number"[^>]*min="1"[^>]*max="25"[^>]*value="5"/);
  });
  it("shows the prompt counter", () => {
    expect(html).toContain("0/4000");
    expect(panel(build([OPEN, { type: "edit", field: "prompt", value: "hola" }]))).toContain("4/4000");
  });
  it("the start button is aria-disabled with a visible reason until everything is valid", () => {
    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Empezar prueba<\/button>/);
    expect(html).toContain(PROBAR.needPrompt);
    const noTick = build([OPEN, { type: "edit", field: "prompt", value: "x" }]);
    expect(panel(noTick)).toContain(PROBAR.needConfirm);
    const bad = build([OPEN, ...FILL, { type: "edit", field: "turns", value: "99" }]);
    expect(panel(bad)).toContain(PROBAR.turnsInvalid);
  });
  it("the start button is enabled for a complete form", () => {
    const ok = panel(build([OPEN, ...FILL]));
    expect(ok).toMatch(/<button(?![^>]*aria-disabled)[^>]*>Empezar prueba<\/button>/);
  });
  it("the disabled reason is also hidden text referenced by aria-describedby", () => {
    const m = /aria-describedby="([^"]+)"[^>]*>Empezar prueba/.exec(html);
    expect(m).not.toBeNull();
    expect(html).toMatch(new RegExp(`<span id="${m![1]}" class="sr-only">${PROBAR.needPrompt}</span>`));
  });
  it("an editor in an unusable phase blocks the start with its reason", () => {
    const ok = build([OPEN, ...FILL]);
    const blocked = panel(ok, { unavailable: PROBAR.unavailableSaving });
    expect(blocked).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Empezar prueba<\/button>/);
    expect(blocked).toContain(PROBAR.unavailableSaving);
  });
  it("shows the unsaved changes banner only when the editor is dirty", () => {
    expect(html).not.toContain("Estás probando los cambios sin guardar.");
    expect(panel(confirming, { dirty: true })).toContain("Estás probando los cambios sin guardar.");
  });
  it("starting disables the button and says so", () => {
    const starting = build([OPEN, ...FILL, { type: "start/begin", generation: 1, draftName: "n", draftDirty: false }]);
    const h = panel(starting);
    expect(starting.phase).toBe("starting");
    expect(h).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Empezar prueba<\/button>/);
    expect(h).toContain(PROBAR.starting);
  });
  it("after an error the card keeps its inputs and shows the message and hint in an alert", () => {
    let s = build([OPEN, { type: "edit", field: "budget", value: "1.5" }, ...FILL]);
    s = probarReduce(s, { type: "start/begin", generation: s.requestId, draftName: "n", draftDirty: false });
    s = probarReduce(s, {
      type: "start/error",
      generation: s.requestId,
      error: { message: "Ya hay pruebas en curso. Espera a que terminen o ciérralas.", hint: PROBAR.tooManyHint },
    });
    expect(s.phase).toBe("error");
    const h = panel(s);
    expect(h).toMatch(/role="alert"[^>]*>[\s\S]*Ya hay pruebas en curso\./);
    expect(h).toContain(PROBAR.tooManyHint);
    expect(h).toContain("Revisa esto");
    expect(h).toContain('value="1.5"');
    expect(h).toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
  });
});

describe("conversation (step 2)", () => {
  function runningState(model: string | null = "haiku"): ProbarState {
    let s = build([OPEN, ...FILL]);
    s = probarReduce(s, { type: "start/begin", generation: s.requestId, draftName: "revisor", draftDirty: true });
    return probarReduce(s, {
      type: "start/ok",
      generation: s.requestId,
      response: { session_id: "s1", max_budget_usd: 0.25, max_turns: 5, tools: ["Read"], draft: true, model },
    });
  }
  const html = panel(runningState(), { cost: 0.0312 });

  it("shows the model the server reported, or inherited", () => {
    expect(html).toContain("Modelo: haiku");
    expect(panel(runningState(null))).toContain("Modelo: heredado");
  });
  it("shows the label, the draft name, the limits and the live cost", () => {
    expect(html).toContain(PROBAR.conversationLabel);
    expect(html).toContain("Prueba con el borrador");
    expect(html).toContain("revisor");
    expect(html).toContain("Tope: 0,25 USD · 5 turnos");
    expect(html).toContain("0,0312 USD");
  });
  it("renders the chat slot and not the confirm card", () => {
    expect(html).toContain('id="chat-slot"');
    expect(html).not.toContain("Empezar prueba");
  });
  it("keeps the unsaved changes banner of the tested draft", () => {
    expect(html).toContain("Estás probando los cambios sin guardar.");
  });
  it("has Terminar prueba and Nueva prueba buttons", () => {
    expect(html).toContain(">Terminar prueba</button>");
    expect(html).toContain(">Nueva prueba</button>");
  });
  it("the cost sits in a polite live region", () => {
    expect(html).toMatch(/<p[^>]*role="status"[^>]*aria-live="polite"[^>]*>[\s\S]*0,0312 USD/);
  });
  it("a closed test shows the final cost sentence and no Terminar button", () => {
    let s = runningState();
    s = probarReduce(s, { type: "finish", sessionId: "s1" });
    const h = panel(s, { cost: 0.03 });
    expect(h).toContain("Prueba terminada: coste 0,03 $");
    expect(h).not.toContain(">Terminar prueba</button>");
    expect(h).toContain(">Nueva prueba</button>");
  });
});

describe("region wiring", () => {
  it("is a labelled region whose heading takes programmatic focus", () => {
    const html = panel(build([OPEN]));
    expect(html).toMatch(/<section[^>]*id="probar-region"[^>]*role="region"[^>]*aria-labelledby="probar-h"|<section[^>]*role="region"[^>]*aria-labelledby="probar-h"[^>]*id="probar-region"/);
    expect(html).toMatch(/<h2[^>]*id="probar-h"[^>]*tabindex="-1"[^>]*>Probar<\/h2>|<h2[^>]*tabindex="-1"[^>]*id="probar-h"[^>]*>Probar<\/h2>/);
  });
  it("is hidden when closed but still rendered", () => {
    const html = panel(build([OPEN]), { open: false });
    expect(html).toMatch(/<section[^>]*hidden/);
  });
  it("has a close button", () => {
    expect(panel(build([OPEN]))).toContain(PROBAR.closePanel);
  });
});

// ------------------------------------------------------------------ bottom bar

const doc: AgentDocOut = {
  id: "revisor",
  scope: "user",
  editable: true,
  read_only_reason: null,
  display_path: "~/.claude/agents/revisor.md",
  hash: "h",
  mtime: 1,
  frontmatter: { name: "Revisor", description: "d", model: null, color: null, tools: null, skills: [], extra_keys: [] },
  body: "Body",
  sections: [],
  managed_blocks: {},
  warnings: [],
};
function loaded(): EditorState {
  let s = reduce(initialState(), { type: "load/start", agentId: "revisor", requestId: 1 });
  s = reduce(s, { type: "load/ok", doc, requestId: 1 });
  return s;
}
function screen(state: EditorState, extra: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(
    createElement(EstudioScreen, { state, agentId: "revisor", tab: 0, onTab: noop, onRetry: noop, onDiscard: noop, ...extra }),
  );
}

describe("Probar button in the bottom bar", () => {
  it("is omitted without onTest", () => {
    expect(screen(loaded())).not.toContain(">Probar</button>");
  });
  it("is enabled with onTest in a usable phase and wires the panel", () => {
    const html = screen(loaded(), { onTest: noop, testOpen: false });
    expect(html).toMatch(/<button(?![^>]*aria-disabled)[^>]*aria-expanded="false"[^>]*>Probar<\/button>|<button(?![^>]*aria-disabled)[^>]*aria-controls="probar-region"[^>]*>Probar<\/button>/);
    expect(html).toContain('aria-controls="probar-region"');
  });
  it("reflects the open panel", () => {
    expect(screen(loaded(), { onTest: noop, testOpen: true })).toMatch(/aria-expanded="true"[^>]*>Probar<\/button>|>Probar<\/button>/);
    expect(screen(loaded(), { onTest: noop, testOpen: true })).toContain('aria-expanded="true"');
  });
  for (const [phase, reason] of [
    ["conflicto", PROBAR.unavailableConflict],
    ["guardando", PROBAR.unavailableSaving],
  ] as const) {
    it(`is aria-disabled with its reason in ${phase}`, () => {
      const html = screen({ ...loaded(), phase }, { onTest: noop });
      expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Probar<\/button>/);
      expect(html).toContain(reason);
    });
  }
  it("renders the probar slot above the bar, inside the screen", () => {
    const html = screen(loaded(), { onTest: noop, probar: createElement("div", { id: "slot-probar" }) });
    expect(html.indexOf("slot-probar")).toBeGreaterThan(html.indexOf("estudio-grid"));
    expect(html.indexOf("slot-probar")).toBeLessThan(html.indexOf("estudio-bar"));
  });
});

describe("copy", () => {
  it("never mentions removed or unrelated features", () => {
    const all = JSON.stringify(PROBAR).toLowerCase();
    for (const word of ["gimnasio", "creador", "exportar", "generación", "buscador de skills"]) {
      expect(all).not.toContain(word);
    }
  });
});
