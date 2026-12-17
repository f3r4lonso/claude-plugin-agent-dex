import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Skills, type SkillsProps } from "./Skills";
import { initialState, isDirty, reduce, changedFields, type EditorState } from "./estudioState";
import { EVIL, installedSkills } from "./skillsFixtures";
import { addSkill, removeSkill, skillsChangeToAction } from "./skillsModel";
import { MSG } from "./mensajes";
import type { AgentDocOut } from "./studioTypes";

const base: SkillsProps = {
  skills: ["code-review", "ghost"],
  originalSkills: ["code-review", "ghost"],
  installed: installedSkills,
  results: installedSkills,
  status: "ready",
  query: "",
  readOnly: false,
  onChange: () => {},
  onQuery: () => {},
  onRetry: () => {},
};
const render = (over: Partial<SkillsProps> = {}) => renderToStaticMarkup(createElement(Skills, { ...base, ...over }));
const count = (html: string, text: string) => html.split(text).length - 1;
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0]);

describe("Skills: assigned list", () => {
  it("shows name, description, scope and the 'No instalada' badge as text", () => {
    const html = render();
    expect(html).toContain("Reviews code before it ships.");
    expect(html).toContain('title="Reviews code before it ships."');
    expect(count(html, MSG.skillsNotInstalled)).toBe(1);
    expect(html).toContain("ghost");
  });
  it("does not mark anything while the installed list is unknown", () => {
    expect(render({ installed: null })).not.toContain(MSG.skillsNotInstalled);
  });
  it("shows attention notes in Spanish for each assigned skill", () => {
    const html = render({ skills: ["deploy-helper", "pdf-tools"], originalSkills: [] });
    for (const t of [MSG.skillsAttScripts, MSG.skillsAttHooks, MSG.skillsAttTools, MSG.skillsAttLinks, MSG.skillsAttIncomplete]) {
      expect(html).toContain(t);
    }
  });
  it("labels every remove button with the skill name", () => {
    const html = render();
    expect(html).toContain('aria-label="Quitar la skill code-review"');
    expect(html).toContain('aria-label="Quitar la skill ghost"');
  });
  it("shows the empty state with the focus button", () => {
    const html = render({ skills: [], originalSkills: [] });
    expect(html).toContain(MSG.emptyNoSkills);
    expect(html).toContain(MSG.emptyNoSkillsAction);
  });
  it("marks entries added since the last save", () => {
    const html = render({ skills: ["code-review", "ghost", "pdf-tools"] });
    expect(count(html, MSG.skillsUnsaved)).toBe(1);
  });
});

describe("Skills: search and results", () => {
  it("has a labelled search input limited to 100 characters", () => {
    const html = render();
    const input = /<input[^>]*>/.exec(html)![0];
    expect(html).toMatch(/<label[^>]*for="([^"]+)"[^>]*><strong>Buscar entre las skills instaladas/);
    const id = /id="([^"]+)"/.exec(input)![1]!;
    expect(html).toContain(`for="${id}"`);
    expect(input).toContain('maxLength="100"');
  });
  it("lists results with scope badges and a result count in a status region", () => {
    const html = render();
    for (const s of ["Usuario", "Proyecto", "Plugin: office", "Plugin: other"]) expect(html).toContain(s);
    expect(html).toMatch(/role="status"[^>]*>[^<]*5 resultados/);
    expect(html).toContain('aria-label="Añadir la skill pdf-tools"');
  });
  it("shows both rows for a name present in two scopes", () => {
    const html = render();
    expect(count(html, 'aria-label="Añadir la skill code-review"')).toBe(2);
  });
  it("renders the preview with file names escaped as text", () => {
    const html = render();
    expect(html).toContain("<details");
    expect(html).toContain(MSG.skillsPreview);
    expect(html).toContain("scripts/deploy.sh");
    expect(html).not.toContain(EVIL);
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });
  it("caps the preview file list at 50 names", () => {
    const files = Array.from({ length: 60 }, (_, i) => `f${i}.md`);
    const html = render({ results: [{ ...installedSkills[0]!, files }] });
    expect(html).toContain("f49.md");
    expect(html).not.toContain("f50.md");
  });
  it("disables Añadir with the reason when already assigned (case-insensitive)", () => {
    const html = render({ skills: ["Code-Review"] });
    const add = buttons(html).filter((b) => b.includes("Añadir la skill code-review"));
    expect(add).toHaveLength(2);
    for (const b of add) expect(b).toContain("disabled");
    expect(html).toContain(MSG.skillsAlreadyUsed);
  });
  it("shows the confirmation note next to Añadir for attention skills only", () => {
    const html = render({ skills: [] });
    expect(count(html, MSG.skillsConfirmNote)).toBe(2);
  });
  it("hides every action when read-only", () => {
    const html = render({ readOnly: true });
    expect(html).not.toContain("Quitar la skill");
    expect(html).not.toContain("Añadir la skill");
    expect(html).not.toContain(MSG.emptyNoSkillsAction);
    expect(html).toContain(MSG.skillsReadOnly);
    expect(render({ readOnly: true, skills: [], originalSkills: [] })).not.toContain(MSG.emptyNoSkillsAction);
  });
});

describe("Skills: states", () => {
  it("loading without results shows a busy status", () => {
    const html = render({ results: null, status: "loading" });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain(MSG.skillsLoading);
  });
  it("refreshing keeps the previous results, busy and dimmed", () => {
    const html = render({ status: "loading" });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Añadir la skill pdf-tools");
  });
  it("ready is not busy", () => {
    expect(render()).not.toContain('aria-busy="true"');
  });
  it("error shows the message with a retry button", () => {
    const html = render({ results: null, status: "error", errorMessage: "Algo falló en el servidor." });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Algo falló en el servidor.");
    expect(html).toContain(MSG.retry);
  });
  it("empty search says so", () => {
    expect(render({ results: [], query: "zzz" })).toContain(MSG.skillsNoResults);
  });
});

describe("Skills: store integration", () => {
  const doc: AgentDocOut = {
    id: "user:demo",
    scope: "user",
    editable: true,
    read_only_reason: null,
    display_path: "~/.claude/agents/demo.md",
    hash: "h1",
    mtime: 1,
    frontmatter: { name: "demo", description: "d", model: null, color: null, tools: null, skills: ["a"], extra_keys: [] },
    body: "b\n",
    sections: [],
    managed_blocks: {},
    warnings: [],
  };
  const loaded = (): EditorState =>
    [
      { type: "load/start", agentId: doc.id, requestId: 1 },
      { type: "load/ok", doc, requestId: 1 },
    ].reduce((s, a) => reduce(s, a as never), initialState());

  it("add marks dirty and only changes skills; add then remove returns to clean", () => {
    const s0 = loaded();
    const s1 = reduce(s0, skillsChangeToAction(addSkill(s0.draft!.frontmatter!.skills!, "b")));
    expect(isDirty(s1)).toBe(true);
    expect(changedFields(s1)).toEqual(["skills"]);
    expect(s1.draft!.frontmatter!.skills).toEqual(["a", "b"]);
    expect(s1.draft!.body).toBe(s0.draft!.body);
    const s2 = reduce(s1, skillsChangeToAction(removeSkill(s1.draft!.frontmatter!.skills!, "b")));
    expect(isDirty(s2)).toBe(false);
  });
});
