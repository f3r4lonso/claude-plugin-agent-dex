// Pure helpers of the Estudio screen (no React): tabs, keyboard navigation, ids, route link, file text.
import { currentValidation, type EditorState } from "./estudioState";
import { TAB_LABELS } from "./mensajes";
import type { Draft } from "./studioTypes";

export const TABS = TAB_LABELS.map((label, index) => ({ index, label }));

/** Roving-tabindex navigation of a tablist: arrows wrap, Home/End jump, anything else keeps the tab. */
export function nextTabIndex(key: string, current: number, count: number): number {
  if (count <= 0) return current;
  switch (key) {
    case "ArrowRight":
      return (current + 1) % count;
    case "ArrowLeft":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return current;
  }
}

/** Stable DOM ids for every tab and its panel; the agent id is made safe for use in an id. */
export function tabIds(agentId: string): { tabs: string[]; panels: string[] } {
  const safe = agentId.replace(/[^\w-]/g, "_");
  return {
    tabs: TABS.map((t) => `estudio-${safe}-tab-${t.index}`),
    panels: TABS.map((t) => `estudio-${safe}-panel-${t.index}`),
  };
}

export type ViewState = "loading" | "error" | "readonly" | "editing";

export function viewState(s: EditorState): ViewState {
  if (s.phase === "cargando") return "loading";
  if (s.phase === "error") return "error";
  if (s.phase === "solo-lectura") return "readonly";
  return "editing";
}

/** Hash link to the editor of an agent (the id is encoded; App decodes it). */
export function studioHref(id: string): string {
  return `#/estudio/${encodeURIComponent(id)}`;
}

/** Approximation of the agent file from a draft; used only until the server renders the real one. */
function rebuildFile(draft: Draft): string {
  const fm = draft.frontmatter ?? {};
  const lines: string[] = ["---"];
  if (fm.name != null) lines.push(`name: ${fm.name}`);
  if (fm.description != null) lines.push(`description: ${fm.description}`);
  if (fm.model) lines.push(`model: ${fm.model}`);
  if (fm.color) lines.push(`color: ${fm.color}`);
  if (fm.tools) lines.push(`tools: ${fm.tools.join(", ")}`);
  if (fm.skills && fm.skills.length) lines.push(`skills: ${fm.skills.join(", ")}`);
  lines.push("---", "", draft.body ?? "");
  return lines.join("\n");
}

/** Text of the right-hand panel: the server-rendered file when it is current, else a rebuild of the draft. */
export function fileTextForPanel(s: EditorState): string {
  const v = currentValidation(s);
  if (v && v.renderedFile) return v.renderedFile;
  return s.draft ? rebuildFile(s.draft) : "";
}

/** True when the panel text is the file rendered by the server for the current draft. */
export function isFileExact(s: EditorState): boolean {
  const v = currentValidation(s);
  return !!v && v.renderedFile !== "";
}
