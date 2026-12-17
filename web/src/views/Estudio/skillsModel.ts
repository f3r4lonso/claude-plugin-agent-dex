// Pure helpers of the Skills tab: assigned rows, attention notes, list editing and query handling.
import type { EditorAction } from "./estudioState";
import { MSG, TAB_LABELS, describeError } from "./mensajes";
import type { InstalledSkill } from "./studioTypes";

export const SKILLS_TAB = TAB_LABELS.indexOf("Skills");
export const MAX_QUERY = 100;
export const SEARCH_DELAY_MS = 300;
export const PREVIEW_FILES = 50;

export const skillsKey = (agentId: string): string => `skills-${agentId}`;

export const skillsChangeToAction = (skills: string[]): EditorAction => ({ type: "edit/skills", skills });

export const describeSkillsError = (e: unknown): string => describeError(e);

const lower = (s: string): string => s.toLowerCase();
// Control characters (C0 and C1) are replaced by a space, then spaces collapse.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;

/** Trim, collapse whitespace, drop control characters and cap at 100 code points. */
export function sanitizeQuery(q: string): string {
  const clean = q.replace(CONTROL, " ").replace(/\s+/g, " ").trim();
  const points = [...clean];
  return points.length > MAX_QUERY ? points.slice(0, MAX_QUERY).join("").trimEnd() : clean;
}

const ATTENTION_ORDER: Array<[string, string]> = [
  ["scripts", MSG.skillsAttScripts],
  ["hooks", MSG.skillsAttHooks],
  ["tools", MSG.skillsAttTools],
  ["links", MSG.skillsAttLinks],
  ["incomplete", MSG.skillsAttIncomplete],
];

/** Spanish notes for attention tokens, in a stable order; unknown tokens give one generic note at the end. */
export function attentionNotes(tokens: readonly string[]): string[] {
  const known = new Set(ATTENTION_ORDER.map(([t]) => t));
  const notes = ATTENTION_ORDER.filter(([t]) => tokens.includes(t)).map(([, text]) => text);
  if (tokens.some((t) => !known.has(t))) notes.push(MSG.skillsAttUnknown);
  return notes;
}

/** "Usuario", "Proyecto" or "Plugin: <name>". */
export function scopeLabel(scope: string, plugin: string | null): string {
  if (scope === "user") return MSG.skillsScopeUser;
  if (scope === "project") return MSG.skillsScopeProject;
  if (scope === "plugin") return plugin ? `${MSG.skillsScopePlugin}: ${plugin}` : MSG.skillsScopePlugin;
  return scope;
}

export interface AssignedRow {
  /** Spelling stored in the file. */
  name: string;
  skill: InstalledSkill | null;
  /** True only when the installed list is known and has no match (case-insensitive). */
  notInstalled: boolean;
  notes: string[];
}

/**
 * One row per assigned name, never dropping any. The match is case-insensitive; when several installed skills
 * share the name, the exact spelling wins, then the first in the list (its attention tokens are the ones shown).
 */
export function assignedRows(skills: readonly string[], installedAll: readonly InstalledSkill[] | null): AssignedRow[] {
  return skills.map((name) => {
    if (installedAll === null) return { name, skill: null, notInstalled: false, notes: [] };
    const matches = installedAll.filter((s) => lower(s.name) === lower(name));
    const skill = matches.find((s) => s.name === name) ?? matches[0] ?? null;
    return { name, skill, notInstalled: skill === null, notes: skill ? attentionNotes(skill.attention) : [] };
  });
}

export function canAdd(skills: readonly string[], name: string): { ok: boolean; reason: string | null } {
  const used = skills.some((s) => lower(s.trim()) === lower(name.trim()));
  return used ? { ok: false, reason: MSG.skillsAlreadyUsed } : { ok: true, reason: null };
}

/** Appends at the end; returns the same array when the name is already there (case-insensitive). */
export function addSkill(skills: string[], name: string): string[] {
  const n = name.trim();
  if (!n || !canAdd(skills, n).ok) return skills;
  return [...skills, n];
}

/**
 * Removes exactly one entry: the first exact-case match, else the first case-insensitive one.
 * Never mutates; returns the same array when nothing matches.
 */
export function removeSkill(skills: string[], name: string): string[] {
  let i = skills.indexOf(name);
  if (i < 0) i = skills.findIndex((s) => lower(s) === lower(name));
  return i < 0 ? skills : skills.filter((_, n) => n !== i);
}

/** Where focus goes after adding the result at `index`: the next row that can still be added, else the previous, else the search. */
export function focusAfterAdd(results: readonly InstalledSkill[], skills: readonly string[], index: number): number | "search" {
  const ok = (i: number) => canAdd(skills, results[i]!.name).ok;
  for (let i = index + 1; i < results.length; i++) if (ok(i)) return i;
  for (let i = index - 1; i >= 0; i--) if (ok(i)) return i;
  return "search";
}
