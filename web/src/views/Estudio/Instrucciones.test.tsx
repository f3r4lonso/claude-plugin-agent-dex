import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Instrucciones, type InstruccionesProps } from "./Instrucciones";
import { initialState, isDirty, reduce } from "./estudioState";
import { editCard, instruccionesChangeToAction, joinBody, splitBody } from "./instruccionesModel";
import { MSG } from "./mensajes";
import type { AgentDocOut } from "./studioTypes";

const START = "<!-- agent-dex:lessons:start (no editar a mano; lo gestiona el Gimnasio) -->";
const END = "<!-- agent-dex:lessons:end -->";
const BODY = "Eres un revisor.\n\n## Reglas\n- Sé claro.\n\n## Notas\nAlgo extra\nmás\n";

const base: InstruccionesProps = {
  body: BODY,
  originalBody: BODY,
  readOnly: false,
  freeText: false,
  onFreeTextChange: () => {},
  onChange: () => {},
};
const render = (over: Partial<InstruccionesProps> = {}) =>
  renderToStaticMarkup(createElement(Instrucciones, { ...base, ...over }));
const count = (html: string, text: string) => html.split(text).length - 1;
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

describe("Instrucciones guided mode", () => {
  it("shows the five cards in order with their questions and example details", () => {
    const html = render();
    const titles = ["Rol", "Reglas", "Formato de salida", "Límites", "Funciones"].map((n) =>
      html.indexOf(`>${n}`),
    );
    expect(titles.every((t) => t > -1)).toBe(true);
    expect([...titles].sort((a, b) => a - b)).toEqual(titles);
    for (const q of [
      "¿Quién eres y para qué existes?",
      "¿Qué debes hacer siempre y qué nunca?",
      "¿Cómo entregas el resultado?",
      "¿Cuándo debes parar o preguntar?",
      "¿Qué tareas sabes hacer?",
    ]) {
      expect(html).toContain(q);
    }
    expect(count(html, "<details>")).toBe(5);
    expect(count(html, MSG.instrExample)).toBe(5);
    expect(count(html, "<textarea")).toBe(5);
  });

  it("puts the content of each card in its textarea and marks missing ones", () => {
    const html = render();
    expect(html).toMatch(/<textarea[^>]*data-card="rol"[^>]*>Eres un revisor\.\n\n<\/textarea>/);
    expect(html).toMatch(/<textarea[^>]*data-card="reglas"[^>]*>- Sé claro\.\n\n<\/textarea>/);
    expect(html).toMatch(/<textarea[^>]*data-card="formato"[^>]*><\/textarea>/);
    expect(count(html, MSG.instrEmptyCard)).toBe(3);
  });

  it("lists other sections read-only with the sentence and the free text hint", () => {
    const html = render();
    expect(html).toContain(MSG.instrOthersTitle);
    expect(html).toContain("Notas");
    expect(html).toContain("Algo extra");
    expect(html).toContain("El Estudio las conserva sin cambios.");
    expect(html).toContain(MSG.instrOthersHint);
    expect(count(html, "<textarea")).toBe(5);
  });

  it("wires every card with a section, heading, real label and describedby", () => {
    const html = render();
    expect(count(html, "<section")).toBe(6);
    for (const c of ["rol", "reglas", "formato", "limites", "funciones"]) {
      const id = `instrucciones-card-${c}`;
      expect(html).toContain(`aria-labelledby="${id}-title"`);
      expect(html).toContain(`<h3 id="${id}-title">`);
      expect(html).toContain(`for="${id}-text"`);
      expect(html).toMatch(new RegExp(`<textarea[^>]*id="${id}-text"[^>]*aria-describedby="${id}-help[^"]*instrucciones-counter`));
      expect(html).toContain(`id="${id}-help"`);
    }
    expect(html).toContain('id="instrucciones-counter"');
  });

  it("flags changed cards with text, not colour alone", () => {
    expect(render()).not.toContain(MSG.instrChanged);
    const html = render({ body: BODY.replace("Sé claro", "Sé breve") });
    expect(count(html, MSG.instrChanged)).toBe(1);
  });

  it("mentions the managed block without printing its marker text", () => {
    const html = render({ body: `${BODY}\n${START}\n- una\n${END}\n` });
    expect(html).toContain(MSG.instrBlockNote);
    expect(html).not.toContain("agent-dex:lessons");
    expect(html).not.toContain("Gimnasio");
  });

  it("offers the switch to free text", () => {
    expect(render()).toContain(MSG.instrToFree);
  });
});

describe("Instrucciones free text mode", () => {
  it("shows a single textarea with the whole body and the way back", () => {
    const html = render({ freeText: true });
    expect(count(html, "<textarea")).toBe(1);
    expect(html).toContain(escape(BODY.slice(0, 20)));
    expect(html).toContain(MSG.instrToCards);
    expect(html).not.toMatch(/<button[^>]*disabled/);
    expect(html).toContain('for="instrucciones-free-text"');
  });

  it("opens in free text with the reason when the block is in the middle", () => {
    const body = `## Rol\na\n\n${START}\n- x\n${END}\n## Notas\nb\n`;
    const html = render({ body, originalBody: body });
    expect(count(html, "<textarea")).toBe(1);
    expect(html).toContain(MSG.instrBlockNotLast);
    expect(html).toContain(MSG.instrFreeBlockWarning);
    expect(html).toMatch(/<button[^>]*disabled[^>]*aria-describedby="instrucciones-reason"/);
    expect(html).toContain(MSG.instrToCardsBlocked);
  });

  it("is free for a duplicated block and for an unclosed fence", () => {
    expect(render({ body: `${START}\n${END}\n${START}\n${END}\n` })).toContain(MSG.instrBlockDuplicated);
    expect(render({ body: "```\nx\n" })).toContain(MSG.instrOpenFence);
  });
});

describe("Instrucciones read-only and size", () => {
  it("disables every control with the explanation", () => {
    for (const freeText of [false, true]) {
      const html = render({ readOnly: true, freeText });
      expect(html).toContain(MSG.instrReadOnly);
      const tags = [...html.matchAll(/<(textarea|button)[^>]*>/g)].map((m) => m[0]);
      expect(tags.length).toBeGreaterThan(0);
      for (const t of tags) expect(t).toContain("disabled");
    }
  });

  it("shows the live counter in characters and bytes (emoji is one character)", () => {
    const html = render({ body: "😀" });
    expect(html).toContain("1 caracteres · 4 bytes");
    expect(html).not.toContain(MSG.instrSoftWarning);
  });

  it("warns softly above 8,000 characters and errors above 256 KB", () => {
    const long = render({ body: "a".repeat(8001) });
    expect(long).toContain("Instrucciones muy largas gastan contexto.");
    expect(long).not.toContain(MSG.instrTooLarge);
    const huge = render({ body: "a".repeat(256 * 1024 + 1), freeText: true });
    expect(huge).toContain(MSG.instrTooLarge);
    expect(huge).toContain('role="alert"');
  });
});

describe("store wiring", () => {
  const doc: AgentDocOut = {
    id: "a",
    scope: "user",
    editable: true,
    read_only_reason: null,
    display_path: "p",
    hash: "h",
    mtime: 1,
    frontmatter: { name: "A", description: "d", model: "sonnet", color: "red", tools: ["Read"], skills: ["s"], extra_keys: [] },
    body: BODY,
    sections: [],
    managed_blocks: {},
    warnings: [],
  };
  it("changes only the body and marks the draft dirty", () => {
    let s = reduce(initialState(), { type: "load/start", agentId: "a", requestId: 1 });
    s = reduce(s, { type: "load/ok", doc, requestId: 1 });
    expect(isDirty(s)).toBe(false);
    const newBody = joinBody(editCard(splitBody(BODY), "reglas", "- Sé breve.\n\n"));
    const action = instruccionesChangeToAction(newBody);
    expect(action).toEqual({ type: "edit/body", body: newBody });
    const next = reduce(s, action);
    expect(isDirty(next)).toBe(true);
    expect(next.draft?.body).toBe(BODY.replace("Sé claro", "Sé breve"));
    expect(next.draft?.frontmatter).toEqual(s.draft?.frontmatter);
  });
});
