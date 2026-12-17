import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Memoria, type MemoriaProps } from "./Memoria";
import { idleConfirm } from "./memoriaModel";
import type { MemoryOut } from "./studioTypes";

const memory: MemoryOut = {
  lessons: [
    { id: "b1", text: "Una", round: null, active: true },
    { id: "b2", text: "Dos", round: null, active: true },
  ],
  block_hash: "bh", hash: "fh", warnings: [],
};
const noop = () => {};
const base: MemoriaProps = {
  status: "refreshing", memory, canRemove: { ok: false, reason: "Actualizando las lecciones…" }, confirm: idleConfirm, message: null,
  onAsk: noop, onCancel: noop, onConfirm: noop, onRetry: noop, onDismissMessage: noop,
};
const render = (over: Partial<MemoriaProps> = {}) => renderToStaticMarkup(createElement(Memoria, { ...base, ...over }));
const count = (html: string, text: string) => html.split(text).length - 1;

describe("Memoria refreshing", () => {
  it("keeps the list visible, busy, with every Quitar disabled and the reason shown", () => {
    const html = render();
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Una");
    expect(html).toContain("Dos");
    expect(count(html, 'aria-disabled="true"')).toBe(2);
    expect(html).toContain("Actualizando las lecciones…");
    expect(html).toContain("aria-describedby");
  });
  it("is not busy when ready", () => {
    const html = render({ status: "ready", canRemove: { ok: true } });
    expect(html).not.toContain('aria-busy="true"');
    expect(html).not.toContain('aria-disabled="true"');
  });
});
