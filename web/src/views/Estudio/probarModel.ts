// Pure helpers of the Probar panel: effective tools preview, limits, start guard, request body and error texts.
import type { Phase } from "./estudioState";
import { describeError, MSG, PROBAR, scrubPaths } from "./mensajes";
import { StudioError, type Catalog, type Draft, type TestSessionRequest } from "./studioTypes";

/** Caps of a test. The server enforces the same ranges (api config STUDIO_TEST_*). */
export const LIMITS = {
  budget: { default: 0.25, min: 0.01, max: 5 },
  turns: { default: 5, min: 1, max: 25 },
  promptMax: 4000,
} as const;

/** What a test may use when the draft declares no list (server READ_ONLY_TOOLS). */
export const DEFAULT_TOOLS: readonly string[] = ["Read", "Glob", "Grep"];

const lower = (s: string): string => s.toLowerCase();

// Whitespace of Python's str.strip() (the server strips the declared model with it), which is not JS trim():
// it includes \x1c-\x1f and \x85, and not the BOM.
const PY_SPACE = "\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const PY_STRIP = new RegExp(`^[${PY_SPACE}]+|[${PY_SPACE}]+$`, "g");

const KNOWN_MODEL_ALIASES: readonly string[] = ["haiku", "sonnet", "opus"];

/**
 * The model the server will pass to the SDK for a declared one, or null when the session default applies.
 * Mirrors api/src/agent_dex/sessions.py (`Session.effective_model`): strip, then exactly haiku, sonnet or opus
 * (case-sensitive) or a "claude-" prefix. A model configured on the server overrides this; the response says which.
 */
export function previewModel(model: string | null | undefined): string | null {
  if (typeof model !== "string") return null;
  const declared = model.replace(PY_STRIP, "");
  return KNOWN_MODEL_ALIASES.includes(declared) || declared.startsWith("claude-") ? declared : null;
}

/**
 * Tools the test will really have: the declared ones that the catalog marks `readonly` with grants `none` or `files`.
 * Mirrors api/src/agent_dex/sessions.py `effective_tools`: no list (or an empty one) gives the default read-only set;
 * entries are split on commas, trimmed and matched case-insensitively; filtered, mcp and network tools never pass.
 * Without a catalog only the default read-only tools can be confirmed.
 */
export function effectiveToolsPreview(catalog: Catalog | null, tools: readonly string[] | null | undefined): string[] {
  if (!tools || tools.length === 0) return [...DEFAULT_TOOLS];
  const safe = new Map<string, string>();
  if (catalog) {
    for (const t of catalog.tools) {
      if (t.readonly === true && (t.grants === "none" || t.grants === "files")) safe.set(lower(t.name), t.name);
    }
  } else {
    for (const name of DEFAULT_TOOLS) safe.set(lower(name), name);
  }
  const out: string[] = [];
  for (const entry of tools) {
    for (const part of String(entry).split(",")) {
      const name = safe.get(lower(part.trim()));
      if (name && !out.includes(name)) out.push(name);
    }
  }
  return out;
}

// ---------- limits ----------

export interface LimitInput {
  budget: number | string | null | undefined;
  turns: number | string | null | undefined;
}

export interface NormalizedLimits {
  ok: boolean;
  budget: number | null;
  turns: number | null;
  errors: { budget?: string; turns?: string };
}

function toNumber(v: number | string | null | undefined): number {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return Number.NaN;
  const text = v.trim().replace(",", ".");
  return text === "" ? Number.NaN : Number(text);
}

/** Range checks without clamping: an out-of-range value is an error to show, never silently changed. */
export function normalizeLimits(input: LimitInput): NormalizedLimits {
  const errors: NormalizedLimits["errors"] = {};
  let budget: number | null = null;
  let turns: number | null = null;

  const rawBudget = toNumber(input.budget);
  if (Number.isFinite(rawBudget)) {
    const cents = rawBudget * 100;
    if (Math.abs(cents - Math.round(cents)) > 1e-7) {
      // Never round silently: the amount shown must be the amount sent.
      errors.budget = PROBAR.budgetDecimals;
    } else {
      const exact = Math.round(cents) / 100;
      if (exact >= LIMITS.budget.min && exact <= LIMITS.budget.max) budget = exact;
    }
  }
  if (budget === null && !errors.budget) errors.budget = PROBAR.budgetInvalid;

  const rawTurns = toNumber(input.turns);
  if (Number.isInteger(rawTurns) && rawTurns >= LIMITS.turns.min && rawTurns <= LIMITS.turns.max) turns = rawTurns;
  if (turns === null) errors.turns = PROBAR.turnsInvalid;

  return { ok: budget !== null && turns !== null, budget, turns, errors };
}

// ---------- form and start guard ----------

export interface ProbarForm {
  prompt: string;
  /** Kept as typed so the user can edit freely; validated by normalizeLimits. */
  budget: string;
  turns: string;
  confirmed: boolean;
}

export function initialForm(): ProbarForm {
  return { prompt: "", budget: String(LIMITS.budget.default), turns: String(LIMITS.turns.default), confirmed: false };
}

/** Characters (code points) of the trimmed prompt, as the server counts them. */
export const promptLength = (prompt: string): number => [...prompt.trim()].length;

export function canStart(form: ProbarForm & { starting?: boolean }): { ok: boolean; reason?: string } {
  if (form.starting) return { ok: false, reason: PROBAR.starting };
  const len = promptLength(form.prompt);
  if (len === 0) return { ok: false, reason: PROBAR.needPrompt };
  if (len > LIMITS.promptMax) return { ok: false, reason: PROBAR.promptTooLong };
  const limits = normalizeLimits({ budget: form.budget, turns: form.turns });
  if (limits.errors.budget) return { ok: false, reason: limits.errors.budget };
  if (limits.errors.turns) return { ok: false, reason: limits.errors.turns };
  if (!form.confirmed) return { ok: false, reason: PROBAR.needConfirm };
  return { ok: true };
}

/**
 * The exact body of the start request, or null while the form cannot start (so `confirmed: true` only exists
 * when the checkbox is ticked). Only name, description, model, tools and body of the draft are sent.
 */
export function startRequest(form: ProbarForm, draft: Draft): TestSessionRequest | null {
  if (!canStart(form).ok) return null;
  const limits = normalizeLimits({ budget: form.budget, turns: form.turns });
  const fm = draft.frontmatter ?? {};
  return {
    frontmatter: {
      name: fm.name ?? "",
      description: fm.description ?? "",
      model: fm.model ?? null,
      tools: fm.tools ? [...fm.tools] : null,
    },
    body: draft.body ?? "",
    prompt: form.prompt.trim(),
    max_budget_usd: limits.budget as number,
    max_turns: limits.turns as number,
    confirmed: true,
  };
}

// ---------- labels ----------

const comma = (n: number, digits: number): string => n.toFixed(digits).replace(".", ",");

/** A spend cap with two decimals and a decimal comma: "0,25". */
export function capLabel(usd: number): string {
  return comma(Number.isFinite(usd) && usd > 0 ? usd : 0, 2);
}

/** Cost spent so far: "0,25 USD"; small amounts keep four decimals (like the rest of the app). */
export function costLabel(usd: number): string {
  const n = Number.isFinite(usd) && usd > 0 ? usd : 0;
  return `${comma(n, n > 0 && n < 0.1 ? 4 : 2)} USD`;
}

/** «Modelo previsto» value: the model the server would use, else the inherit text. */
export function modelLabel(model: string | null | undefined): string {
  return previewModel(model) ?? MSG.modelInherit;
}

/**
 * Everything the confirm card shows that the tick refers to: predicted model, effective tools, cap and turns.
 * When it changes the tick no longer applies and must be given again.
 */
export function confirmationKey(
  form: Pick<ProbarForm, "budget" | "turns">,
  draft: Draft | null | undefined,
  catalog: Catalog | null,
): string {
  const limits = normalizeLimits({ budget: form.budget, turns: form.turns });
  return JSON.stringify([
    previewModel(draft?.frontmatter?.model),
    effectiveToolsPreview(catalog, draft?.frontmatter?.tools ?? null),
    limits.budget ?? `invalid:${form.budget.trim()}`,
    limits.turns ?? `invalid:${form.turns.trim()}`,
  ]);
}

/** A test that is still live must be closed when the Estudio goes away or the agent changes. */
export function shouldCloseOnLeave(s: { phase: string; sessionId: string | null }): boolean {
  return s.phase === "running" && s.sessionId !== null;
}

/** Why the Probar button cannot be used in this editor phase (null when it can). */
export function testUnavailableReason(phase: Phase): string | null {
  switch (phase) {
    case "cargando":
      return PROBAR.unavailableLoading;
    case "error":
      return PROBAR.unavailableError;
    case "conflicto":
      return PROBAR.unavailableConflict;
    case "guardando":
      return PROBAR.unavailableSaving;
    default:
      return null;
  }
}

// ---------- errors ----------

export interface StartError {
  message: string;
  hint: string | null;
}

/** Spanish message (and an optional next-step hint) for a failed start. Never shows absolute paths. */
export function startError(e: unknown): StartError {
  if (e instanceof StudioError) {
    if (e.status === 429 || e.code === "too_many_tests") {
      const message = scrubPaths(e.message).trim();
      return { message: message || PROBAR.tooManyMessage, hint: PROBAR.tooManyHint };
    }
    if (e.status === 400 && e.code === "confirmation_required") {
      return { message: e.message.trim() || PROBAR.confirmationRequired, hint: null };
    }
    if (e.status === 422) {
      const text = e.message.trim() || e.errors[0] || "";
      if (text) return { message: scrubPaths(text), hint: null };
    }
  }
  return { message: describeError(e), hint: null };
}
