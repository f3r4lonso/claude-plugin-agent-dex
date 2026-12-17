// State of the "Ver cambios" panel. It lives next to the container, never in the editor store:
// opening, reading or closing the panel must not touch the draft.
import type { DiffOut } from "./studioTypes";

export interface PanelState {
  open: boolean;
  status?: "loading" | "ok" | "error";
  diff?: DiffOut;
  message?: string;
  /** Custom heading and intro (comparing with a stored version); absent for the unsaved-changes view. */
  title?: string;
  intro?: string;
}

export type PanelAction =
  | { type: "start"; title?: string; intro?: string }
  | { type: "ok"; diff: DiffOut }
  | { type: "error"; message: string }
  | { type: "close" };

export const closedPanel: PanelState = { open: false };

/** The heading and intro stay with the panel through loading, result and error. */
const heading = (s: PanelState): Pick<PanelState, "title" | "intro"> => ({
  ...(s.title === undefined ? {} : { title: s.title }),
  ...(s.intro === undefined ? {} : { intro: s.intro }),
});

export function panelReduce(s: PanelState, a: PanelAction): PanelState {
  switch (a.type) {
    case "start":
      return {
        open: true,
        status: "loading",
        ...(a.title === undefined ? {} : { title: a.title }),
        ...(a.intro === undefined ? {} : { intro: a.intro }),
      };
    case "ok":
      return s.open && s.status === "loading" ? { open: true, status: "ok", diff: a.diff, ...heading(s) } : s;
    case "error":
      return s.open && s.status === "loading" ? { open: true, status: "error", message: a.message, ...heading(s) } : s;
    case "close":
      return closedPanel;
  }
}
