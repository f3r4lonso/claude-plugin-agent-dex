import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { riskSetKey } from "./riesgosModel";
import { RiesgoDialog, type RiesgoDialogProps } from "./RiesgoDialog";
import type { Risk } from "./studioTypes";

const HIGH: Risk = { id: "tool:Bash", text: "Podrá ejecutar comandos en tu ordenador.", level: "high" };
const EXTREME: Risk = { id: "permission:bypassPermissions", text: "Hará cosas sin preguntarte.", level: "extreme" };
const base: RiesgoDialogProps = { open: true, agentName: "revisor", risks: [HIGH], onConfirm: () => {}, onCancel: () => {} };
const render = (p: Partial<RiesgoDialogProps> = {}) =>
  renderToStaticMarkup(createElement(RiesgoDialog, { ...base, ...p }));

describe("RiesgoDialog", () => {
  it("renders nothing when closed", () => {
    expect(render({ open: false })).toBe("");
  });

  it("is a modal dialog labelled by its title and described by its text", () => {
    const html = render();
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    const labelled = /aria-labelledby="([^"]+)"/.exec(html)![1]!;
    const described = /aria-describedby="([^"]+)"/.exec(html)![1]!;
    expect(html).toContain(`id="${labelled}"`);
    expect(html).toContain(`id="${described}"`);
    expect(html).toContain("Este cambio da más poder al agente");
  });

  it("lists every risk with its level label", () => {
    const html = render({ risks: [HIGH, EXTREME] });
    expect(html).toContain("Podrá ejecutar comandos en tu ordenador.");
    expect(html).toContain("Hará cosas sin preguntarte.");
    expect(html).toContain("Alto");
    expect(html).toContain("Extremo");
  });

  it("has the acknowledgement checkbox with its label and a guarded confirm button", () => {
    const html = render();
    expect(html).toContain("Entiendo y quiero continuar");
    expect(html).toContain('type="checkbox"');
    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Guardar con estos cambios<\/button>/);
    expect(html).toContain("Marca la casilla para poder guardar.");
    expect(html).not.toMatch(/<button[^>]*disabled=""/);
    expect(html).toContain("Cancelar");
  });

  it("does not ask for the name when no risk is extreme", () => {
    expect(render()).not.toContain('type="text"');
  });

  it("asks for the exact agent name on an extreme risk, with a label", () => {
    const html = render({ risks: [EXTREME] });
    expect(html).toContain('type="text"');
    const m = /<input[^>]*type="text"[^>]*>/.exec(html)![0];
    const inputId = /id="([^"]+)"/.exec(m)![1]!;
    expect(html).toContain(`for="${inputId}"`);
    expect(html).toContain("revisor");
  });

  it("renders nothing for an empty risk set", () => {
    expect(render({ risks: [] })).toBe("");
  });

  it("keys the body by the risk set so a changed set starts unacknowledged", () => {
    expect(riskSetKey([HIGH])).not.toBe(riskSetKey([HIGH, EXTREME]));
  });

  it("focuses Cancelar first only for extreme risks", () => {
    expect(render({ risks: [EXTREME] })).toMatch(/<button[^>]*data-autofocus[^>]*>Cancelar/);
    expect(render()).not.toContain("data-autofocus");
  });
});
