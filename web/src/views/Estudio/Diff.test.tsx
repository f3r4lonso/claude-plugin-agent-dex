import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Diff, type DiffProps } from "./Diff";
import type { Risk } from "./studioTypes";

const HUNKS = [
  "--- antes",
  "+++ después",
  "@@ -1,3 +1,3 @@",
  " ---",
  "-name: revisor",
  "+name: revisor-2",
  " description: Revisa código",
];
const RISK: Risk = { id: "tool:Bash", text: "Podrá ejecutar comandos en tu ordenador.", level: "high" };
const render = (p: Partial<DiffProps> = {}) =>
  renderToStaticMarkup(createElement(Diff, { changes: ["Cambió el nombre"], hunks: HUNKS, risks: [], ...p }));

describe("Diff", () => {
  it("lists the summary phrases before the line-by-line diff", () => {
    const html = render();
    expect(html).toContain("Cambió el nombre");
    expect(html.indexOf("Cambió el nombre")).toBeLessThan(html.indexOf("revisor-2"));
  });

  it("marks added and removed lines with text, not only colour", () => {
    const html = render();
    expect(html).toContain("añadido");
    expect(html).toContain("quitado");
    expect(html).toContain("name: revisor-2");
    expect(html).toContain(">+<");
    expect(html).toContain("−");
  });

  it("shows line numbers from the hunk header and keeps the header rows readable", () => {
    const html = render();
    expect(html).toContain("antes");
    expect(html).toContain("después");
    expect(html).toMatch(/diff-no[^>]*>2</);
  });

  it("says there are no changes when everything is empty", () => {
    const html = render({ changes: [], hunks: [] });
    expect(html).toContain("Sin cambios");
    expect(html).not.toContain("<pre");
  });

  it("adds a remainder row for a huge diff", () => {
    const hunks = ["@@ -0,0 +1,2100 @@"];
    for (let i = 0; i < 2100; i++) hunks.push(`+l${i}`);
    const html = render({ hunks });
    expect(html).toContain("y 101 líneas más");
    expect(html).not.toContain("l2050");
  });

  it("lists risks with their level label as text", () => {
    const html = render({
      risks: [RISK, { id: "permission:bypassPermissions", text: "Hará cosas sin preguntarte.", level: "extreme" }],
    });
    expect(html).toContain("Alto");
    expect(html).toContain("Extremo");
    expect(html).toContain("Podrá ejecutar comandos en tu ordenador.");
  });

  it("escapes markup in diff text", () => {
    expect(render({ hunks: ["@@ -1 +1 @@", "+<script>x</script>"] })).not.toContain("<script>");
  });
});
