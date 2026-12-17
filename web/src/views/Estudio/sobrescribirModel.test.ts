import { describe, expect, it } from "vitest";
import { MSG } from "./mensajes";
import { canConfirmOverwrite, OVERWRITE_INITIAL_FOCUS } from "./sobrescribirModel";

describe("sobrescribirModel", () => {
  it("needs the acknowledgement", () => {
    expect(canConfirmOverwrite(false)).toEqual({ ok: false, reason: MSG.overwriteNeedAck });
    expect(canConfirmOverwrite(true)).toEqual({ ok: true });
  });
  it("starts focused on Cancelar", () => {
    expect(OVERWRITE_INITIAL_FOCUS).toBe("cancel");
  });
});
