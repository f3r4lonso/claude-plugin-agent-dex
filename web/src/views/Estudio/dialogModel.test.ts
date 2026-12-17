import { describe, expect, it } from "vitest";
import {
  backdropDecision,
  FOCUSABLE_SELECTOR,
  HIDDEN_ANCESTOR_SELECTOR,
  initialFocusTarget,
  keyDecision,
  restoreTarget,
  shouldSubmit,
  type KeyInput,
} from "./dialogModel";

const base: KeyInput = {
  key: "Tab",
  shiftKey: false,
  isComposing: false,
  keyCode: 9,
  focusIndex: 0,
  focusCount: 3,
  escapeCloses: true,
};
const k = (o: Partial<KeyInput>) => keyDecision({ ...base, ...o });

describe("keyDecision", () => {
  it("closes on Escape when allowed", () => {
    expect(k({ key: "Escape", keyCode: 27 })).toEqual({ action: "close", preventDefault: true });
  });
  it("ignores Escape when the dialog does not allow it", () => {
    expect(k({ key: "Escape", keyCode: 27, escapeCloses: false })).toEqual({ action: "none", preventDefault: false });
  });
  it("does nothing for any key while composing (IME)", () => {
    expect(k({ key: "Escape", isComposing: true })).toEqual({ action: "none", preventDefault: false });
    expect(k({ key: "Escape", keyCode: 229 })).toEqual({ action: "none", preventDefault: false });
    expect(k({ key: "Tab", isComposing: true })).toEqual({ action: "none", preventDefault: false });
    expect(k({ key: "Process", keyCode: 229 })).toEqual({ action: "none", preventDefault: false });
  });
  it("cycles Tab forward with wrap", () => {
    expect(k({ focusIndex: 0 })).toEqual({ action: "focus", index: 1, preventDefault: true });
    expect(k({ focusIndex: 2 })).toEqual({ action: "focus", index: 0, preventDefault: true });
    expect(k({ focusIndex: -1 })).toEqual({ action: "focus", index: 0, preventDefault: true });
  });
  it("cycles Shift+Tab backward with wrap", () => {
    expect(k({ shiftKey: true, focusIndex: 2 })).toMatchObject({ action: "focus", index: 1 });
    expect(k({ shiftKey: true, focusIndex: 0 })).toMatchObject({ action: "focus", index: 2 });
    expect(k({ shiftKey: true, focusIndex: -1 })).toMatchObject({ action: "focus", index: 2 });
  });
  it("keeps one focusable on itself", () => {
    expect(k({ focusCount: 1, focusIndex: 0 })).toMatchObject({ index: 0 });
    expect(k({ focusCount: 1, focusIndex: 0, shiftKey: true })).toMatchObject({ index: 0 });
  });
  it("keeps focus on the dialog itself (index -1) when nothing is focusable", () => {
    expect(k({ focusCount: 0, focusIndex: -1 })).toEqual({ action: "focus", index: -1, preventDefault: true });
    expect(k({ focusCount: 0, shiftKey: true })).toEqual({ action: "focus", index: -1, preventDefault: true });
  });
  it("ignores other keys", () => {
    expect(k({ key: "Enter", keyCode: 13 })).toEqual({ action: "none", preventDefault: false });
    expect(k({ key: "a", keyCode: 65 })).toEqual({ action: "none", preventDefault: false });
  });
});

describe("backdropDecision", () => {
  it("closes the Ver cambios panel but never the risk dialog", () => {
    expect(backdropDecision({ kind: "verCambios" })).toBe("close");
    expect(backdropDecision({ kind: "riesgos" })).toBe("ignore");
    expect(backdropDecision({ kind: "sobrescribir" })).toBe("ignore");
  });
});

describe("restoreTarget", () => {
  const live = { isConnected: true };
  const gone = { isConnected: false };
  const fallback = { isConnected: true };
  it("returns the previous element when connected, else the fallback", () => {
    expect(restoreTarget(live, fallback)).toBe(live);
    expect(restoreTarget(gone, fallback)).toBe(fallback);
    expect(restoreTarget(null, fallback)).toBe(fallback);
  });
});

describe("initialFocusTarget", () => {
  it("starts on Cancelar for extreme risks, else on the title", () => {
    expect(initialFocusTarget({ hasExtremeRisk: true })).toBe("cancel");
    expect(initialFocusTarget({ hasExtremeRisk: false })).toBe("title");
  });
});

describe("shouldSubmit", () => {
  it("submits once, only when allowed", () => {
    expect(shouldSubmit({ ok: true, submitted: false })).toBe(true);
    expect(shouldSubmit({ ok: true, submitted: true })).toBe(false);
    expect(shouldSubmit({ ok: false, submitted: false })).toBe(false);
  });
});

describe("selectors", () => {
  it("covers summary and skips disabled and hidden elements", () => {
    expect(FOCUSABLE_SELECTOR).toContain("summary");
    expect(FOCUSABLE_SELECTOR).toContain("button:not([disabled])");
    expect(FOCUSABLE_SELECTOR).toContain(":not([hidden])");
    expect(HIDDEN_ANCESTOR_SELECTOR).toContain('[aria-hidden="true"]');
    expect(HIDDEN_ANCESTOR_SELECTOR).toContain("[hidden]");
  });
});
