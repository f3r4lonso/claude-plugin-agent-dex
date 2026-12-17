// Pure logic of the "save mine over the external version" confirmation.
import { MSG } from "./mensajes";

/** Cancelar is focused first: the action replaces someone else's changes. */
export const OVERWRITE_INITIAL_FOCUS = "cancel" as const;

export function canConfirmOverwrite(acknowledged: boolean): { ok: boolean; reason?: string } {
  return acknowledged ? { ok: true } : { ok: false, reason: MSG.overwriteNeedAck };
}
