import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Identidad, type IdentidadProps } from "./Identidad";
import { testCatalog as catalog } from "./identidadFixtures";
import { MSG } from "./mensajes";

const base: IdentidadProps = {
  draft: { name: "revisor", description: "Úsalo cuando revises código", model: null, color: null },
  originalName: "revisor",
  catalog,
  readOnly: false,
  validation: null,
  onChange: () => {},
};
const render = (over: Partial<IdentidadProps> = {}) =>
  renderToStaticMarkup(createElement(Identidad, { ...base, ...over }));
const ids = (html: string) => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!);

describe("Identidad", () => {
  it("pairs every label with a control", () => {
    const html = render();
    const fors = [...html.matchAll(/<label[^>]* for="([^"]+)"/g)].map((m) => m[1]!);
    expect(fors.length).toBeGreaterThanOrEqual(4);
    for (const f of fors) expect(ids(html)).toContain(f);
    for (const l of [MSG.nameLabel, MSG.descriptionLabel, MSG.modelLabel, MSG.colorLabel]) {
      expect(html).toContain(`<strong>${l}</strong></label>`);
    }
  });
  it("points aria-describedby at existing elements", () => {
    const html = render({ draft: { ...base.draft, name: "" } });
    const refs = [...html.matchAll(/aria-describedby="([^"]+)"/g)].flatMap((m) => m[1]!.split(" "));
    expect(refs.length).toBeGreaterThan(3);
    for (const r of refs) expect(ids(html)).toContain(r);
  });
  it("shows a role=alert and aria-invalid for a missing name", () => {
    const html = render({ draft: { ...base.draft, name: "" } });
    expect(html).toMatch(/role="alert"[^>]*>[^<]*Escribe un nombre/);
    expect(html).toContain('aria-invalid="true"');
  });
  it("shows no alert for a good draft", () => {
    expect(render()).not.toContain('role="alert"');
  });
  it("description helper starts with Úsalo cuando… and shows the counter", () => {
    const html = render();
    expect(html).toContain("Úsalo cuando…");
    expect(html).toContain("27 / 1.024 caracteres");
  });
  it("read-only disables controls and explains", () => {
    const html = render({ readOnly: true });
    expect(html).toContain(MSG.identityReadOnly);
    expect(html).toMatch(/<input[^>]*readonly=""/i);
    expect(html).toMatch(/<textarea[^>]*readonly=""/i);
    expect(html.match(/<select[^>]*disabled/g)).toHaveLength(2);
  });
  it("keeps an unknown model with the custom input", () => {
    const html = render({ draft: { ...base.draft, model: "gpt-x" } });
    expect(html).toContain("gpt-x (valor actual)");
    expect(html).toContain(MSG.modelOtherLabel);
    expect(html).toContain(MSG.modelUnknown);
    expect(html).toContain('value="gpt-x"');
  });
  it("hides the custom input for an alias", () => {
    expect(render({ draft: { ...base.draft, model: "opus" } })).not.toContain(MSG.modelOtherLabel);
  });
  it("shows Spanish colour labels and a swatch with text", () => {
    const html = render({ draft: { ...base.draft, color: "blue" } });
    for (const c of ["rojo", "azul", "verde", "amarillo", "morado", "naranja", "rosa", "cian", "Sin color"]) {
      expect(html).toContain(`>${c}</option>`);
    }
    expect(html).toContain('value="blue" selected=""');
    expect(html).toMatch(/class="swatch"[^>]*aria-hidden="true"[^>]*><\/span><span>azul<\/span>/);
  });
  it("falls back to text inputs and a message without a catalog", () => {
    const html = render({ catalog: null });
    expect(html).toContain(MSG.identityCatalogError);
    expect(html).not.toContain("<select");
  });
  it("summary dedupes messages already shown inline", () => {
    const html = render({
      draft: { ...base.draft, name: "" },
      validation: { errors: ["Falta el nombre: cada agente necesita uno.", "Falta algo en el servidor"], warnings: ["Aviso del servidor"] },
    });
    expect(html.split(MSG.nameRequired)).toHaveLength(2);
    expect(html).toContain("Falta algo en el servidor");
    expect(html).toMatch(/role="status"[^>]*>(?:(?!<\/ul>).)*Aviso del servidor/);
  });
  it("omits the summary when there is nothing extra", () => {
    expect(render({ validation: { errors: [], warnings: [] } })).not.toContain(MSG.identitySummaryLabel);
  });
  it("shows the real server name-missing message once (inline only)", () => {
    const html = render({
      draft: { ...base.draft, name: "" },
      validation: { errors: ["Falta el nombre: cada agente necesita uno."], warnings: [] },
    });
    expect(html).not.toContain("Falta el nombre");
    expect(html).toContain(MSG.nameRequired);
  });
  it("shows server-only and secret errors in the summary", () => {
    const html = render({
      validation: {
        errors: ["Ya existe un agente 'revisor' en tu carpeta de usuario.", "Parece que hay una clave en el texto (token). Quítala antes de guardar."],
        warnings: [],
      },
    });
    expect(html).toContain("Ya existe un agente");
    expect(html).toContain("Parece que hay una clave");
  });
  it("shows the hint for an empty custom model only", () => {
    expect(render({ draft: { ...base.draft, model: "claude-x-1" } })).not.toContain(MSG.modelNoModelHint);
  });
});
