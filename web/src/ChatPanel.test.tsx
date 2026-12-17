import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatPanel, isBusy, isEnded, resultNote, statusLine } from "./ChatPanel";

const noop = async () => {};

describe("pure helpers", () => {
  it("isEnded is true only for finished statuses", () => {
    for (const status of ["done", "limit", "error", "cancelled"] as const) expect(isEnded({ status })).toBe(true);
    for (const status of ["starting", "running", "idle"] as const) expect(isEnded({ status })).toBe(false);
    expect(isEnded(undefined)).toBe(false);
  });
  it("isBusy is true only while running", () => {
    expect(isBusy({ status: "running" })).toBe(true);
    expect(isBusy({ status: "idle" })).toBe(false);
    expect(isBusy(undefined)).toBe(false);
  });
  it("statusLine keeps the exact normal-chat wording", () => {
    expect(statusLine({ status: "idle", cost_usd: 0.5, max_budget_usd: 1, max_turns: 20 })).toBe("Estado: idle · 0.50 $ de 1.00 $ · máx. 20 turnos");
    expect(statusLine({ status: "idle", cost_usd: 0.03, max_budget_usd: 0.25, max_turns: 5 })).toBe("Estado: idle · 0.0300 $ de 0.25 $ · máx. 5 turnos");
  });
  it("resultNote keeps the exact wording", () => {
    expect(resultNote({ cost_usd: 0.5, turns: 2 })).toBe("Turno completado. · 0.50 $ · 2 turnos");
    expect(resultNote({ is_error: true, cost_usd: 0, turns: 1 })).toBe("El turno terminó con un error. · 0.00 $ · 1 turnos");
    expect(resultNote({ limit: "Límite de turnos", cost_usd: 1, turns: 5 })).toBe("Límite de turnos · 1.00 $ · 5 turnos");
  });
});

describe("ChatPanel markup (same as the normal chat before the extraction)", () => {
  const intro = createElement("p", { className: "muted small" }, "Modo interactivo");
  it("without a session: intro, empty state, composer, no finish button", () => {
    const html = renderToStaticMarkup(
      createElement(ChatPanel, { sid: null, intro, empty: { title: "Habla con X", hint: "Escribe tu primer mensaje abajo." }, onSend: noop, onFinish: () => {} }),
    );
    expect(html.startsWith('<div class="chat"><p class="muted small">Modo interactivo</p>')).toBe(true);
    expect(html).toContain('<div class="empty"><p class="empty-title">Habla con X</p><div class="empty-body">Escribe tu primer mensaje abajo.</div></div>');
    expect(html).toContain('<form class="composer">');
    expect(html).toContain('<span class="sr-only">Mensaje</span>');
    expect(html).toContain('placeholder="Escribe un mensaje…"');
    expect(html).toMatch(/<button class="btn btn-primary" type="submit" disabled="">Enviar<\/button>/);
    expect(html).not.toContain("Terminar chat");
    expect(html).not.toContain("Detener");
  });
  it("with a session: transcript region and the default finish label", () => {
    const html = renderToStaticMarkup(createElement(ChatPanel, { sid: "s1", onSend: noop, onFinish: () => {} }));
    expect(html).toContain('<div class="transcript" role="log" aria-live="polite" aria-label="Conversación">');
    expect(html).toContain(">Terminar chat</button>");
  });
  it("a custom finish label, a banner slot and a disabled input", () => {
    const html = renderToStaticMarkup(
      createElement(ChatPanel, { sid: "s1", banner: createElement("p", { id: "b" }, "aviso"), onSend: noop, onFinish: () => {}, finishLabel: "Terminar prueba", inputDisabled: true }),
    );
    expect(html).toContain(">Terminar prueba</button>");
    expect(html).toContain('<p id="b">aviso</p>');
    expect(html).toMatch(/<textarea[^>]*disabled=""/);
  });
  it("no finish button without onFinish", () => {
    expect(renderToStaticMarkup(createElement(ChatPanel, { sid: "s1", onSend: noop }))).not.toContain("Terminar");
  });
});
