import { describe, expect, it } from "vitest";
import {
  addSkill,
  assignedRows,
  attentionNotes,
  canAdd,
  describeSkillsError,
  focusAfterAdd,
  removeSkill,
  sanitizeQuery,
  scopeLabel,
  skillsChangeToAction,
  skillsKey,
  SKILLS_TAB,
} from "./skillsModel";
import { installedSkills } from "./skillsFixtures";
import { MSG, TAB_LABELS } from "./mensajes";
import { StudioError } from "./studioTypes";

describe("sanitizeQuery", () => {
  it("trims, collapses spaces and strips control characters", () => {
    expect(sanitizeQuery("  a   b \t\n c  ")).toBe("a b c");
    expect(sanitizeQuery("a\u0000b\u0007c")).toBe("a b c");
  });
  it("caps at 100 code points without cutting a pair", () => {
    const long = "\u{1F600}".repeat(150);
    expect([...sanitizeQuery(long)]).toHaveLength(100);
    expect(sanitizeQuery("x".repeat(120))).toHaveLength(100);
  });
});

describe("attentionNotes", () => {
  it("returns Spanish notes in a stable order", () => {
    expect(attentionNotes(["links", "scripts"])).toEqual([MSG.skillsAttScripts, MSG.skillsAttLinks]);
    expect(attentionNotes(["incomplete", "tools", "hooks", "scripts", "links"])).toEqual([
      MSG.skillsAttScripts,
      MSG.skillsAttHooks,
      MSG.skillsAttTools,
      MSG.skillsAttLinks,
      MSG.skillsAttIncomplete,
    ]);
  });
  it("flags unknown tokens once with a generic note and dedupes", () => {
    expect(attentionNotes(["zzz", "scripts", "other", "scripts"])).toEqual([MSG.skillsAttScripts, MSG.skillsAttUnknown]);
    expect(attentionNotes([])).toEqual([]);
  });
});

describe("scopeLabel", () => {
  it("names the scope, with the plugin", () => {
    expect(scopeLabel("user", null)).toBe("Usuario");
    expect(scopeLabel("project", null)).toBe("Proyecto");
    expect(scopeLabel("plugin", "office")).toBe("Plugin: office");
    expect(scopeLabel("plugin", null)).toBe("Plugin");
  });
});

describe("canAdd / addSkill / removeSkill", () => {
  it("refuses a name already used, case-insensitively, with the reason", () => {
    expect(canAdd(["Code-Review"], "code-review")).toEqual({ ok: false, reason: MSG.skillsAlreadyUsed });
    expect(canAdd(["x"], "code-review")).toEqual({ ok: true, reason: null });
  });
  it("appends at the end, never duplicates and never mutates", () => {
    const list = Object.freeze(["b", "a"]) as string[];
    expect(addSkill(list, "c")).toEqual(["b", "a", "c"]);
    expect(addSkill(list, "A")).toBe(list);
    expect(list).toEqual(["b", "a"]);
  });
  it("removes exactly one: the first exact-case match, else the first case-insensitive one", () => {
    expect(removeSkill(["A", "a", "b"], "a")).toEqual(["A", "b"]);
    expect(removeSkill(["A", "b"], "a")).toEqual(["b"]);
    expect(removeSkill(["A", "a"], "A")).toEqual(["a"]);
    const list = Object.freeze(["x"]) as string[];
    expect(removeSkill(list, "nope")).toBe(list);
    expect(list).toEqual(["x"]);
  });
  it("keeps names that discovery does not know", () => {
    expect(removeSkill(["ghost", "b"], "b")).toEqual(["ghost"]);
  });
});

describe("assignedRows", () => {
  it("matches installed skills case-insensitively, preferring the exact spelling", () => {
    const rows = assignedRows(["Code-Review", "deploy-helper", "ghost"], installedSkills);
    expect(rows.map((r) => r.name)).toEqual(["Code-Review", "deploy-helper", "ghost"]);
    expect(rows[0]!.skill?.name).toBe("code-review");
    expect(rows[0]!.notInstalled).toBe(false);
    expect(rows[1]!.notes).toEqual([MSG.skillsAttScripts, MSG.skillsAttHooks]);
    expect(rows[2]!.skill).toBeNull();
    expect(rows[2]!.notInstalled).toBe(true);
  });
  it("is unknown (not marked) while the installed list is not loaded", () => {
    const rows = assignedRows(["ghost"], null);
    expect(rows[0]!.notInstalled).toBe(false);
  });
});

describe("focusAfterAdd", () => {
  const results = installedSkills;
  it("goes to the next row that can still be added, else the previous, else the search", () => {
    expect(focusAfterAdd(results, ["code-review"], 0)).toBe(1);
    expect(focusAfterAdd(results, ["weird"], 4)).toBe(3);
    expect(focusAfterAdd([results[0]!], ["code-review"], 0)).toBe("search");
  });
});

describe("misc", () => {
  it("builds the store action, the key and the tab index", () => {
    expect(skillsChangeToAction(["a"])).toEqual({ type: "edit/skills", skills: ["a"] });
    expect(skillsKey("x")).toBe("skills-x");
    expect(SKILLS_TAB).toBe(TAB_LABELS.indexOf("Skills"));
  });
  it("describes errors with the shared mapping", () => {
    expect(describeSkillsError(new StudioError(500, "internal", ""))).toBe("Algo falló en el servidor.");
    expect(describeSkillsError(new TypeError("x"))).toBe(MSG.network);
  });
});
