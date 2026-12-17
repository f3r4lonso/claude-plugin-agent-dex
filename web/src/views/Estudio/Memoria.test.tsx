import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Memoria, type MemoriaProps } from "./Memoria";
import { idleConfirm } from "./memoriaModel";
import { MSG, memoriaRemoveAria } from "./mensajes";
import type { MemoryOut } from "./studioTypes";

const memory: MemoryOut = {
  lessons: [
    { id: "b1", text: "Responde siempre en español", round: null, active: true },
    { id: "b2", text: "Cita las fuentes", round: null, active: true },
  ],
  block_hash: "bh", hash: "fh", warnings: [],
};
const noop = () => {};
const base: MemoriaProps = {
  status: "ready", memory, canRemove: { ok: true }, confirm: idleConfirm, message: null,
  onAsk: noop, onCancel: noop, onConfirm: noop, onRetry: noop, onDismissMessage: noop,
};
const render = (over: Partial<MemoriaProps> = {}) => renderToStaticMarkup(createElement(Memoria, { ...base, ...over }));
const count = (html: string, text: string) => html.split(text).length - 1;

describe("Memoria tab", () => {
  it("renders the header and a list with one row and one Quitar button per lesson", () => {
    const html = render();
    expect(html).toContain("Lecciones guardadas en el bloque gestionado del archivo.");
    expect(html).toContain("<ul");
    expect(count(html, "<li")).toBe(2);
    expect(html).toContain("Responde siempre en español");
    expect(html).toContain(`aria-label="${memoriaRemoveAria("Responde siempre en español")}"`);
    expect(html).toContain('aria-label="Quitar la lección: Cita las fuentes"');
    expect(count(html, ">Quitar<")).toBe(2);
  });
  it("shows the empty state", () => {
    const html = render({ memory: { ...memory, lessons: [] } });
    expect(html).toContain("Este agente no tiene lecciones guardadas.");
    expect(html).not.toContain("<li");
  });
  it("shows loading as a status", () => {
    const html = render({ status: "loading", memory: null });
    expect(html).toContain("Cargando las lecciones");
    expect(html).toContain('role="status"');
  });
  it("shows an error as an alert with Reintentar", () => {
    const html = render({ status: "error", memory: null, errorMessage: "No se pudo leer." });
    expect(html).toContain('role="alert"');
    expect(html).toContain("No se pudo leer.");
    expect(html).toContain("Reintentar");
  });
  it("shows server warnings in a status region", () => {
    const html = render({ memory: { ...memory, warnings: ["El bloque de lecciones está dañado."] } });
    expect(html).toContain('role="status"');
    expect(html).toContain("El bloque de lecciones está dañado.");
  });
  it("no warnings region without warnings", () => {
    expect(render()).not.toContain('role="status"');
  });
  it("disables the buttons with a visible reason", () => {
    const reason = "Guarda o descarta tus cambios antes de quitar lecciones.";
    const html = render({ canRemove: { ok: false, reason } });
    expect(html).toContain(reason);
    expect(count(html, 'aria-disabled="true"')).toBe(2);
    expect(html).toContain("aria-describedby");
  });
  it("hides the buttons in read-only agents", () => {
    const html = render({ canRemove: { ok: false, hidden: true } });
    expect(html).not.toContain(">Quitar<");
    expect(html).toContain("Responde siempre en español");
  });
  it("shows the confirmation row for the asked lesson only", () => {
    const html = render({ confirm: { kind: "confirm", index: 1, id: "b2" } });
    expect(html).toContain("¿Quitar esta lección? Se crea una versión y puedes recuperarla desde Versiones.");
    expect(count(html, "¿Quitar esta lección?")).toBe(1);
    expect(html).toContain("Cancelar");
    expect(html).toContain('role="group"');
  });
  it("shows progress while removing and keeps buttons disabled", () => {
    const html = render({ confirm: { kind: "removing", index: 0, id: "b1" } });
    expect(html).toContain("Quitando…");
    expect(html).toContain('aria-disabled="true"');
  });
  it("renders the result message: ok as status, error as alert", () => {
    expect(render({ message: { kind: "ok", text: "Lección quitada." } })).toContain("Lección quitada.");
    const err = render({ message: { kind: "error", text: MSG.memoriaConflict } });
    expect(err).toContain('role="alert"');
    expect(err).toContain("No se pudo quitar: el archivo cambió fuera de la app.");
  });
  it("never mentions unbuilt features", () => {
    const html = render({ confirm: { kind: "confirm", index: 0, id: "b1" } });
    for (const w of ["Gimnasio", "Creador", "exportar", "generaci", "buscador"]) expect(html).not.toContain(w);
  });
});
