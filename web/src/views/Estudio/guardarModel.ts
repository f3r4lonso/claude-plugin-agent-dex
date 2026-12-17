// Pure helpers of the save flow (banners, notices, rename, rescued drafts). No React, no DOM.
import {
  currentValidation,
  isDirty,
  runSave,
  type Dispatch,
  type EditorDeps,
  type EditorState,
  type GetState,
  type Phase,
} from "./estudioState";
import { studioHref } from "./estudioView";
import { MSG } from "./mensajes";
import type { Draft } from "./studioTypes";

export type ConflictOption = "load-new" | "view-diff" | "keep-mine";

/** Buttons of the banner for the current state: a conflict, an external change, or nothing. */
export function conflictOptions(s: EditorState): ConflictOption[] {
  if (s.phase === "conflicto") {
    // Keeping "mine" only makes sense while there is something of mine to keep.
    return isDirty(s) ? ["load-new", "view-diff", "keep-mine"] : ["load-new", "view-diff"];
  }
  if (s.phase === "listo" && s.external) return ["load-new", "view-diff"];
  return [];
}

/** True when choosing "Guardar los míos encima" must go through the confirmation dialog. */
export function needsOverwriteConfirmation(s: EditorState): boolean {
  return s.phase === "conflicto" && s.conflict !== null && isDirty(s);
}

/** Label of "load the new file" in the external banner: a dirty draft is rescued, and the label says so. */
export function externalLoadLabel(dirty: boolean): string {
  return dirty ? MSG.externalLoadNewDirty : MSG.conflictLoadNew;
}

/**
 * Confirmed "save mine over the external version": rebase onto the external hash and save in one step.
 * runSave reads the live state AFTER the rebase, so it sends the new base hash. Outside a conflict the
 * rebase is a no-op and this is a plain save.
 */
export function runOverwriteSave(
  dispatch: Dispatch,
  deps: Pick<EditorDeps, "saveAgent" | "now">,
  getState: GetState,
  confirmedRisks: string[] = [],
  typedName?: string,
) {
  dispatch({ type: "conflict/keep-mine" });
  return runSave(dispatch, deps, getState, confirmedRisks, typedName);
}

/** The hash to show after the agent's id changed, or null when nothing changes. */
export function hashAfterRename(oldId: string, newId: string): string | null {
  if (!newId || newId === oldId) return null;
  return studioHref(newId);
}

/** True when `hash` is the editor route of agent `id` (the id may be percent-encoded). */
export function isHashOf(hash: string, id: string): boolean {
  const m = /^#\/?estudio\/([^?]*)/.exec(hash);
  if (!m) return false;
  try {
    return decodeURIComponent(m[1]!) === id;
  } catch {
    return m[1] === id;
  }
}

/** Only a conflict moves focus: the owner must decide. Everything else never steals it. */
export function focusPolicy(phase: Phase): "alert" | "none" {
  return phase === "conflicto" ? "alert" : "none";
}

const lf = (t: string) => t.replace(/\r\n/g, "\n");

/** Plain text of a rescued draft, for the Copiar button. Stable: same draft, same text. */
export function rescuedDraftToText(draft: Draft): string {
  const fm = draft.frontmatter;
  const lines: string[] = [];
  const field = (label: string, value: string | null | undefined) => {
    if (value != null && value.trim() !== "") lines.push(`${label}: ${value}`);
  };
  if (fm) {
    field(MSG.nameLabel, fm.name);
    field(MSG.descriptionLabel, fm.description);
    field(MSG.modelLabel, fm.model);
    field(MSG.colorLabel, fm.color);
    field(
      MSG.rescuedToolsLabel,
      fm.tools === undefined ? undefined : fm.tools === null ? MSG.rescuedToolsAll : fm.tools.join(", "),
    );
    field(MSG.rescuedSkillsLabel, fm.skills && fm.skills.length ? fm.skills.join(", ") : undefined);
  }
  if (draft.body !== undefined) {
    if (lines.length) lines.push("");
    lines.push(`${MSG.rescuedBodyLabel}:`, lf(draft.body));
  }
  return lines.join("\n");
}

export type TopAlert = { kind: "message"; text: string } | { kind: "invalid"; errors: string[] };

const NO_MESSAGE_PHASES: ReadonlySet<Phase> = new Set<Phase>(["cargando", "error", "solo-lectura", "bloqueado"]);

/**
 * What the top alert region says. The state message covers backup failures, too-large and network errors
 * (the locked and read-only texts have their own banner). Validation errors appear only for a save that
 * failed with them and only while the draft is the one that was sent (`invalidAttempt` = its draftVersion).
 */
export function topAlert(s: EditorState, invalidAttempt: number | null): TopAlert | null {
  if (s.message && !NO_MESSAGE_PHASES.has(s.phase)) return { kind: "message", text: s.message };
  const v = currentValidation(s);
  if (invalidAttempt !== null && invalidAttempt === s.draftVersion && v && v.errors.length > 0) {
    return { kind: "invalid", errors: v.errors };
  }
  return null;
}

export type SaveOutcome = "saved" | "unchanged" | "risks" | "conflict" | "locked" | "invalid" | "other" | "aborted";

/** Classifies a finished runSave from the states before and after it. */
export function saveOutcome(result: { aborted?: string }, before: EditorState, after: EditorState): SaveOutcome {
  if (result.aborted) return "aborted";
  if (after.lastSaved && after.lastSaved !== before.lastSaved) {
    // The server answers with the existing newest version and the same hash when nothing was written.
    return before.baseHash !== null && after.lastSaved.hash === before.baseHash ? "unchanged" : "saved";
  }
  if (after.phase === "conflicto") return "conflict";
  if (after.phase === "bloqueado") return "locked";
  if (after.pendingRisks && after.pendingRisks.length > 0 && after.pendingRisks !== before.pendingRisks) return "risks";
  if (after.validation !== before.validation && after.validation && after.validation.errors.length > 0) return "invalid";
  return "other";
}

export type Notice =
  | {
      kind: "saved";
      version: number;
      versionId: string;
      /** undefined = not known yet, null = nothing older to go back to. */
      olderId: string | null | undefined;
    }
  | { kind: "unchanged"; version: number }
  | { kind: "undone"; version: number }
  | { kind: "restored"; version: number }
  | { kind: "revert-error"; version: number; text: string }
  | { kind: "undo-error"; version: number; text: string };

const NO_NOTICE_PHASES: ReadonlySet<Phase> = new Set<Phase>(["cargando", "error", "solo-lectura"]);

/** A notice belongs to one draft version: any later edit (or reload) hides it. */
export function noticeVisible(n: Notice | null, s: EditorState): boolean {
  return n !== null && n.version === s.draftVersion && !NO_NOTICE_PHASES.has(s.phase);
}

export function canUndo(n: Notice): boolean {
  return n.kind === "saved" && typeof n.olderId === "string";
}

/** The version right after `versionId` in a newest-first list, or null. */
export function olderVersionId(list: ReadonlyArray<{ id: string }>, versionId: string): string | null {
  const i = list.findIndex((v) => v.id === versionId);
  return i < 0 ? null : (list[i + 1]?.id ?? null);
}

export type CopyResult = "copied" | "failed" | "unavailable";

/** Copies text; never throws. `clip` is injected (navigator.clipboard in the app). */
export async function copyToClipboard(
  text: string,
  clip: { writeText(text: string): Promise<void> } | undefined,
): Promise<CopyResult> {
  if (!clip) return "unavailable";
  try {
    await clip.writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}
