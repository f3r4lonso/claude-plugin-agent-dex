import { describe, expect, it } from "vitest";
import { MSG } from "./mensajes";
import {
  formatAbsolute,
  formatDate,
  LABEL_MAX,
  relativeTime,
  revertTarget,
  rowModel,
  sanitizeLabel,
  shortHash,
  sizeLabel,
  sourceLabel,
} from "./versionesModel";
import type { VersionMeta } from "./studioTypes";

const NOW = 1_800_000_000;
const MIN = 60;
const H = 3600;
const D = 86400;

const v = (id: string, over: Partial<VersionMeta> = {}): VersionMeta => ({
  id, at: NOW - 100, source: "studio", note: "", hash: `hash-${id}-0123456789`, label: null, ref: null, size: 1536, ...over,
});

describe("relativeTime", () => {
  const table: Array<[string, number, string]> = [
    ["just now", 0, MSG.relNow],
    ["seconds", 59, MSG.relNow],
    ["one minute", MIN, "hace 1 min"],
    ["five minutes", 5 * MIN, "hace 5 min"],
    ["59 minutes", 59 * MIN, "hace 59 min"],
    ["one hour", H, "hace 1 h"],
    ["23 hours", 23 * H, "hace 23 h"],
    ["yesterday", 24 * H, MSG.relYesterday],
    ["47 hours", 47 * H, MSG.relYesterday],
    ["two days", 48 * H, "hace 2 días"],
    ["six days", 6 * D, "hace 6 días"],
    ["one week", 7 * D, "hace 1 semana"],
    ["two weeks", 14 * D, "hace 2 semanas"],
    ["eight weeks", 56 * D, "hace 8 semanas"],
  ];
  for (const [name, delta, text] of table) {
    it(name, () => expect(relativeTime(NOW - delta, NOW)).toBe(text));
  }
  it("falls back to the date for old versions", () => {
    const at = NOW - 120 * D;
    expect(relativeTime(at, NOW)).toBe(formatDate(at));
  });
  it("treats future timestamps as now", () => {
    expect(relativeTime(NOW + 5, NOW)).toBe(MSG.relNow);
    expect(relativeTime(NOW + 3 * D, NOW)).toBe(MSG.relNow);
  });
  it("handles invalid values", () => {
    for (const bad of [NaN, Infinity, -Infinity]) expect(relativeTime(bad, NOW)).toBe(MSG.versionsUnknownDate);
    expect(relativeTime(NOW, NaN)).toBe(MSG.versionsUnknownDate);
    expect(formatAbsolute(NaN)).toBe(MSG.versionsUnknownDate);
  });
  it("formats an absolute date with the year", () => {
    expect(formatAbsolute(NOW)).toMatch(/2027/);
  });
});

describe("sourceLabel", () => {
  it("maps the known sources without unbuilt-feature words", () => {
    expect(sourceLabel("studio")).toBe("Estudio");
    expect(sourceLabel("external")).toBe("Fuera de la app");
    expect(sourceLabel("revert")).toBe("Revertida");
    expect(sourceLabel("gym")).toBe("Memoria del agente");
  });
  it("shows an unknown source as it comes", () => {
    expect(sourceLabel("robot")).toBe("robot");
    expect(sourceLabel("")).toBe(MSG.versionsSourceUnknown);
  });
});

describe("sizeLabel / shortHash", () => {
  it("formats KB", () => {
    expect(sizeLabel(1536)).toBe("1,5 KB");
    expect(sizeLabel(2048)).toBe("2 KB");
    expect(sizeLabel(0)).toBe("0 KB");
    expect(sizeLabel(10)).toBe("0,1 KB");
    expect(sizeLabel(NaN)).toBe("0 KB");
  });
  it("keeps the first 8 chars", () => {
    expect(shortHash("abcdef0123456789")).toBe("abcdef01");
    expect(shortHash("abc")).toBe("abc");
  });
});

describe("sanitizeLabel", () => {
  it("trims, collapses whitespace and drops control characters", () => {
    expect(sanitizeLabel("  antes   de\tla\nprueba  ")).toBe("antes de la prueba");
    expect(sanitizeLabel("a\u0000b\u0007c")).toBe("abc");
    expect(sanitizeLabel("a​b")).toBe("ab");
  });
  it("turns empty into null", () => {
    expect(sanitizeLabel("")).toBeNull();
    expect(sanitizeLabel("   \n\t ")).toBeNull();
    expect(sanitizeLabel("\u0000")).toBeNull();
  });
  it("cuts to the limit by characters", () => {
    expect([...sanitizeLabel("x".repeat(100))!].length).toBe(LABEL_MAX);
    expect([...sanitizeLabel("\u{1F600}".repeat(70))!].length).toBe(LABEL_MAX);
  });
});

describe("revertTarget", () => {
  const list = [v("b"), v("a")];
  it("allows an older version of a clean, editable agent", () => {
    expect(revertTarget(list, "a", list[0]!.hash, false, false)).toEqual({ ok: true, versionId: "a" });
  });
  it("refuses read-only first, then unknown, current and dirty", () => {
    expect(revertTarget(list, "a", "x", false, true)).toEqual({ ok: false, reason: "read-only" });
    expect(revertTarget(list, "zzz", "x", false, false)).toEqual({ ok: false, reason: "unknown" });
    expect(revertTarget(list, "b", list[0]!.hash, false, false)).toEqual({ ok: false, reason: "current" });
    expect(revertTarget(list, "b", list[0]!.hash, true, false)).toEqual({ ok: false, reason: "current" });
    expect(revertTarget(list, "a", list[0]!.hash, true, false)).toEqual({ ok: false, reason: "dirty" });
  });
  it("refuses an older version whose content equals the current file", () => {
    const same = [v("b", { hash: "H" }), v("a", { hash: "H" })];
    expect(revertTarget(same, "a", "H", false, false)).toEqual({ ok: false, reason: "same" });
  });
});

describe("rowModel", () => {
  const list = [
    v("c", { hash: "cccccccc1111", label: "Antes del cambio", note: "Guardado desde el Estudio", size: 2048 }),
    v("b", { source: "external", hash: "bbbbbbbb2222" }),
    v("a", { source: "gym", hash: "aaaaaaaa3333" }),
  ];
  it("marks only the row of the current hash and exposes its fields", () => {
    const rows = rowModel(list, "cccccccc1111", false, false);
    expect(rows.map((r) => r.isCurrent)).toEqual([true, false, false]);
    expect(rows[0]).toMatchObject({
      id: "c", sourceLabel: "Estudio", labelBadge: "Marcada: Antes del cambio", sizeLabel: "2 KB", shortHash: "cccccccc",
      note: "Guardado desde el Estudio",
    });
    expect(rows[1]!.labelBadge).toBeNull();
    expect(rows[2]!.sourceLabel).toBe("Memoria del agente");
  });
  it("enables revert only on older rows of a clean editable agent", () => {
    const rows = rowModel(list, "cccccccc1111", false, false);
    expect(rows[0]!.revert).toEqual({ visible: true, enabled: false, reason: MSG.revertBlockedCurrent });
    expect(rows[1]!.revert).toEqual({ visible: true, enabled: true, reason: null });
  });
  it("gives the dirty reason on older rows", () => {
    const rows = rowModel(list, "cccccccc1111", true, false);
    expect(rows[1]!.revert).toEqual({ visible: true, enabled: false, reason: MSG.revertBlockedDirty });
  });
  it("hides revert when read-only", () => {
    const rows = rowModel(list, "cccccccc1111", false, true);
    expect(rows.every((r) => !r.revert.visible)).toBe(true);
  });
  it("has no current row when nothing matches", () => {
    expect(rowModel(list, "other", false, false).some((r) => r.isCurrent)).toBe(false);
  });
});
