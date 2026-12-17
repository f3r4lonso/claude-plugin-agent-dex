// Pure logic of the risk confirmation dialog.
import { MSG, riskLevelLabel } from "./mensajes";
import type { Risk } from "./studioTypes";

export { riskLevelLabel };

export const BYPASS_RISK_ID = "permission:bypassPermissions";

/** The extreme risk (and only it) also asks to type the agent's name. */
export function needsTypedName(risks: Risk[]): boolean {
  return risks.some((r) => r.level === "extreme" || r.id === BYPASS_RISK_ID);
}

/** The typed name must equal the agent's name exactly: case-sensitive, no trimming. */
export function canConfirm(
  risks: Risk[],
  acknowledged: boolean,
  typedName: string,
  agentName: string,
): { ok: boolean; reason?: string } {
  if (risks.length === 0) return { ok: false, reason: MSG.riskNone };
  if (!acknowledged) return { ok: false, reason: MSG.riskNeedAck };
  if (needsTypedName(risks) && (agentName === "" || typedName !== agentName)) {
    return { ok: false, reason: MSG.riskNeedName };
  }
  return { ok: true };
}

/** Stable identity of a set of risks: order-insensitive and deduplicated. Keys the dialog body. */
export function riskSetKey(risks: Risk[]): string {
  return JSON.stringify([...new Set(risks.map((r) => r.id))].sort());
}

export interface ConfirmPayload {
  confirmedRiskIds: string[];
  typedName?: string;
}

/** The server wants every shown risk id confirmed; the name travels only when it was required. */
export function confirmPayload(risks: Risk[], typedName: string): ConfirmPayload {
  const confirmedRiskIds = [...new Set(risks.map((r) => r.id))];
  return needsTypedName(risks) ? { confirmedRiskIds, typedName } : { confirmedRiskIds };
}

/** Fields of the save/revert request body (SaveRequest.confirmed_risks / typed_name). */
export function toSaveConfirmation(p: ConfirmPayload): { confirmed_risks: string[]; typed_name?: string } {
  return p.typedName === undefined
    ? { confirmed_risks: p.confirmedRiskIds }
    : { confirmed_risks: p.confirmedRiskIds, typed_name: p.typedName };
}

/** Focus trap step: index to focus after Tab / Shift+Tab, or null when the key is not handled. -1 = focus outside. */
export function nextFocusIndex(key: string, shiftKey: boolean, current: number, count: number): number | null {
  if (key !== "Tab" || count <= 0) return null;
  if (shiftKey) return current <= 0 ? count - 1 : current - 1;
  return current < 0 || current >= count - 1 ? 0 : current + 1;
}
