// Pure decisions of the shared dialog shell. Dialog.tsx only does DOM glue and calls these.
import { nextFocusIndex } from "./riesgosModel";

const FOCUSABLE_BASE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  '[tabindex]:not([tabindex="-1"])',
];

/** Candidates for the focus trap. `hidden` is excluded here; aria-hidden subtrees via HIDDEN_ANCESTOR_SELECTOR. */
export const FOCUSABLE_SELECTOR = FOCUSABLE_BASE.map((s) => `${s}:not([hidden])`).join(", ");

/** A candidate inside a match of this selector is skipped (display:none is not detectable without a DOM). */
export const HIDDEN_ANCESTOR_SELECTOR = '[hidden], [aria-hidden="true"]';

export interface KeyInput {
  key: string;
  shiftKey: boolean;
  isComposing: boolean;
  keyCode: number;
  /** Index of the focused element among the focusable ones, -1 when focus is elsewhere. */
  focusIndex: number;
  focusCount: number;
  escapeCloses: boolean;
}

export interface KeyDecision {
  action: "none" | "close" | "focus";
  /** For "focus": index among the focusables, or -1 for the dialog box itself. */
  index?: number;
  preventDefault: boolean;
}

const NONE: KeyDecision = { action: "none", preventDefault: false };

export function keyDecision(i: KeyInput): KeyDecision {
  // Keys of an active IME composition belong to the IME (Esc cancels the composition, not the dialog).
  if (i.isComposing || i.keyCode === 229) return NONE;
  if (i.key === "Escape") return i.escapeCloses ? { action: "close", preventDefault: true } : NONE;
  if (i.key === "Tab") {
    if (i.focusCount <= 0) return { action: "focus", index: -1, preventDefault: true };
    const index = nextFocusIndex("Tab", i.shiftKey, i.focusIndex, i.focusCount);
    return index === null ? NONE : { action: "focus", index, preventDefault: true };
  }
  return NONE;
}

export type DialogKind = "verCambios" | "riesgos" | "sobrescribir";

/** The risk and overwrite dialogs are never closed (or confirmed) by a click on the backdrop. */
export function backdropDecision(i: { kind: DialogKind }): "close" | "ignore" {
  return i.kind === "verCambios" ? "close" : "ignore";
}

/** Where focus goes on close: the previous element while it still exists, else the fallback. */
export function restoreTarget<T extends { isConnected: boolean }>(previous: T | null, fallback: T): T {
  return previous && previous.isConnected ? previous : fallback;
}

export function initialFocusTarget(i: { hasExtremeRisk: boolean }): "cancel" | "title" {
  return i.hasExtremeRisk ? "cancel" : "title";
}

/** Guards double activation of the confirm button. */
export function shouldSubmit(s: { ok: boolean; submitted: boolean }): boolean {
  return s.ok && !s.submitted;
}
