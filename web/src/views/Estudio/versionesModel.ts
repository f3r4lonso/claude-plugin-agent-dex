// Pure helpers of the Versiones tab: relative time, labels, row model, revert rules. No React, no DOM.
// Timestamps (`at`) and `now` are epoch SECONDS, as the API sends them.
import {
  MSG,
  relDays,
  relHours,
  relMinutes,
  relWeeks,
  sourceText,
  versionMark,
} from "./mensajes";
import { TAB_LABELS } from "./mensajes";
import type { VersionMeta } from "./studioTypes";

export const VERSIONES_TAB = TAB_LABELS.indexOf("Versiones");
export const LABEL_MAX = 60;

const MIN = 60;
const HOUR = 3600;
const DAY = 86400;
const WEEK = 7 * DAY;

const valid = (n: number): boolean => typeof n === "number" && Number.isFinite(n);

/** Absolute local date and time, e.g. "30 oct 2026, 18:16". */
export function formatAbsolute(at: number): string {
  if (!valid(at)) return MSG.versionsUnknownDate;
  return new Date(at * 1000).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });
}

/** Absolute local date only. */
export function formatDate(at: number): string {
  if (!valid(at)) return MSG.versionsUnknownDate;
  return new Date(at * 1000).toLocaleDateString("es-ES", { dateStyle: "medium" });
}

/** "hace 5 min", "ayer", ... Future timestamps (clock skew) count as now; very old ones show the date. */
export function relativeTime(at: number, now: number): string {
  if (!valid(at) || !valid(now)) return MSG.versionsUnknownDate;
  const delta = now - at;
  if (delta < MIN) return MSG.relNow;
  if (delta < HOUR) return relMinutes(Math.floor(delta / MIN));
  if (delta < DAY) return relHours(Math.floor(delta / HOUR));
  if (delta < 2 * DAY) return MSG.relYesterday;
  if (delta < WEEK) return relDays(Math.floor(delta / DAY));
  const weeks = Math.floor(delta / WEEK);
  if (weeks <= 8) return relWeeks(weeks);
  return formatDate(at);
}

export const sourceLabel = sourceText;

export function sizeLabel(bytes: number): string {
  if (!valid(bytes) || bytes <= 0) return "0 KB";
  const kb = Math.max(0.1, Math.round((bytes / 1024) * 10) / 10);
  return `${kb.toLocaleString("es-ES", { maximumFractionDigits: 1 })} KB`;
}

export const shortHash = (hash: string): string => hash.slice(0, 8);

/** Trim, collapse whitespace, drop control and invisible characters, cap at LABEL_MAX characters. Empty becomes null. */
export function sanitizeLabel(raw: string): string | null {
  const text = raw
    .replace(/\s+/gu, " ")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
  if (!text) return null;
  return [...text].slice(0, LABEL_MAX).join("").trim() || null;
}

export const labelLength = (raw: string): number => [...raw].length;

export type RevertBlock = "read-only" | "unknown" | "current" | "same" | "dirty";
export type RevertCheck = { ok: true; versionId: string } | { ok: false; reason: RevertBlock };

/** Index of the row shown as the current version: the newest one whose hash is the file the editor is based on. */
const currentIndex = (versions: ReadonlyArray<VersionMeta>, currentHash: string): number =>
  currentHash ? versions.findIndex((v) => v.hash === currentHash) : -1;

export function revertTarget(
  versions: ReadonlyArray<VersionMeta>,
  versionId: string,
  currentHash: string,
  isDirty: boolean,
  readOnly: boolean,
): RevertCheck {
  if (readOnly) return { ok: false, reason: "read-only" };
  const i = versions.findIndex((v) => v.id === versionId);
  if (i < 0) return { ok: false, reason: "unknown" };
  if (i === currentIndex(versions, currentHash)) return { ok: false, reason: "current" };
  if (versions[i]!.hash === currentHash) return { ok: false, reason: "same" };
  if (isDirty) return { ok: false, reason: "dirty" };
  return { ok: true, versionId };
}

const REASON_TEXT: Record<Exclude<RevertBlock, "read-only">, string> = {
  unknown: MSG.revertBlockedUnknown,
  current: MSG.revertBlockedCurrent,
  same: MSG.revertBlockedSame,
  dirty: MSG.revertBlockedDirty,
};

export interface RowModel {
  id: string;
  at: number;
  sourceLabel: string;
  note: string;
  labelBadge: string | null;
  sizeLabel: string;
  shortHash: string;
  isCurrent: boolean;
  revert: { visible: boolean; enabled: boolean; reason: string | null };
}

export function rowModel(
  versions: ReadonlyArray<VersionMeta>,
  currentHash: string,
  isDirty: boolean,
  readOnly: boolean,
): RowModel[] {
  const cur = currentIndex(versions, currentHash);
  return versions.map((v, i) => {
    const check = revertTarget(versions, v.id, currentHash, isDirty, readOnly);
    const revert = check.ok
      ? { visible: true, enabled: true, reason: null }
      : check.reason === "read-only"
        ? { visible: false, enabled: false, reason: null }
        : { visible: true, enabled: false, reason: REASON_TEXT[check.reason] };
    return {
      id: v.id,
      at: v.at,
      sourceLabel: sourceLabel(v.source),
      note: v.note,
      labelBadge: v.label ? versionMark(v.label) : null,
      sizeLabel: sizeLabel(v.size),
      shortHash: shortHash(v.hash),
      isCurrent: i === cur,
      revert,
    };
  });
}
