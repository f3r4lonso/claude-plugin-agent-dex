import { describe, expect, it } from "vitest";
import {
  canConfirm,
  confirmPayload,
  needsTypedName,
  nextFocusIndex,
  riskLevelLabel,
  riskSetKey,
  toSaveConfirmation,
} from "./riesgosModel";
import type { Risk } from "./studioTypes";

const HIGH: Risk = { id: "tool:Bash", text: "Podrá ejecutar comandos en tu ordenador.", level: "high" };
const NORMAL: Risk = { id: "tool:Write", text: "Podrá crear y modificar archivos.", level: "normal" };
const EXTREME: Risk = { id: "permission:bypassPermissions", text: "Hará cosas sin preguntarte.", level: "extreme" };

describe("riskLevelLabel", () => {
  it("names each level in Spanish", () => {
    expect(riskLevelLabel("normal")).toBe("Normal");
    expect(riskLevelLabel("high")).toBe("Alto");
    expect(riskLevelLabel("extreme")).toBe("Extremo");
  });
});

describe("needsTypedName", () => {
  it("is true only with an extreme risk", () => {
    expect(needsTypedName([HIGH, NORMAL])).toBe(false);
    expect(needsTypedName([HIGH, EXTREME])).toBe(true);
    expect(needsTypedName([{ id: "permission:bypassPermissions", text: "x", level: "high" }])).toBe(true);
    expect(needsTypedName([])).toBe(false);
  });
});

describe("canConfirm", () => {
  it.each([
    ["not acknowledged", [HIGH], false, "", "agente", false],
    ["acknowledged, no name needed", [HIGH], true, "", "agente", true],
    ["extreme, acknowledged, no name typed", [EXTREME], true, "", "agente", false],
    ["extreme, wrong name", [EXTREME], true, "otro", "agente", false],
    ["extreme, right name", [EXTREME], true, "agente", "agente", true],
    ["extreme, case mismatch", [EXTREME], true, "Agente", "agente", false],
    ["extreme, trailing space is not trimmed", [EXTREME], true, "agente ", "agente", false],
    ["extreme, right name but not acknowledged", [EXTREME], false, "agente", "agente", false],
    ["extreme, empty agent name never matches", [EXTREME], true, "", "", false],
  ])("%s", (_label, risks, ack, typed, name, ok) => {
    const res = canConfirm(risks as Risk[], ack as boolean, typed as string, name as string);
    expect(res.ok).toBe(ok);
    if (!ok) expect(res.reason).toMatch(/\S/);
    else expect(res.reason).toBeUndefined();
  });

  it("gives a different reason for the missing checkbox and the missing name", () => {
    const a = canConfirm([EXTREME], false, "", "x").reason;
    const b = canConfirm([EXTREME], true, "", "x").reason;
    expect(a).not.toBe(b);
  });
});

describe("confirmPayload", () => {
  it("confirms every risk id shown, without the typed name when not required", () => {
    expect(confirmPayload([HIGH, NORMAL], "ignored")).toEqual({ confirmedRiskIds: ["tool:Bash", "tool:Write"] });
  });

  it("adds the typed name only when required, and never repeats an id", () => {
    expect(confirmPayload([HIGH, EXTREME, HIGH], "agente")).toEqual({
      confirmedRiskIds: ["tool:Bash", "permission:bypassPermissions"],
      typedName: "agente",
    });
  });

  it("maps to the fields U8 sends in the save request", () => {
    const risks = [HIGH, EXTREME];
    const req = toSaveConfirmation(confirmPayload(risks, "agente"));
    expect(req).toEqual({ confirmed_risks: risks.map((r) => r.id), typed_name: "agente" });
    const plain = toSaveConfirmation(confirmPayload([HIGH], "agente"));
    expect(plain).toEqual({ confirmed_risks: ["tool:Bash"] });
    expect("typed_name" in plain).toBe(false);
  });
});

describe("nextFocusIndex", () => {
  it("cycles forward and backward", () => {
    expect(nextFocusIndex("Tab", false, 0, 3)).toBe(1);
    expect(nextFocusIndex("Tab", false, 2, 3)).toBe(0);
    expect(nextFocusIndex("Tab", true, 1, 3)).toBe(0);
    expect(nextFocusIndex("Tab", true, 0, 3)).toBe(2);
  });
  it("enters the dialog from outside and ignores other keys or empty dialogs", () => {
    expect(nextFocusIndex("Tab", false, -1, 3)).toBe(0);
    expect(nextFocusIndex("Tab", true, -1, 3)).toBe(2);
    expect(nextFocusIndex("Enter", false, 0, 3)).toBeNull();
    expect(nextFocusIndex("Tab", false, 0, 0)).toBeNull();
    expect(nextFocusIndex("Tab", false, 0, 1)).toBe(0);
  });
});

describe("riskSetKey", () => {
  it("ignores order and duplicates", () => {
    expect(riskSetKey([HIGH, EXTREME])).toBe(riskSetKey([EXTREME, HIGH, HIGH]));
  });
  it("differs for different sets", () => {
    expect(riskSetKey([HIGH])).not.toBe(riskSetKey([HIGH, EXTREME]));
    expect(riskSetKey([HIGH])).not.toBe(riskSetKey([NORMAL]));
    expect(riskSetKey([])).not.toBe(riskSetKey([HIGH]));
  });
});

describe("canConfirm with no risks", () => {
  it("is never ok", () => {
    const res = canConfirm([], true, "x", "x");
    expect(res.ok).toBe(false);
    expect(res.reason).toMatch(/\S/);
  });
});
