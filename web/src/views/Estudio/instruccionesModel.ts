// Instrucciones tab model: a lossless TypeScript port of the server splitter (api/src/agent_dex/agent_editor/body.py).
// Pure functions, no React. `joinBody(splitBody(b)) === b` for every string: nothing is normalised on the way through.
import type { EditorAction } from "./estudioState";
import { MSG } from "./mensajes";

export type Canonical = "rol" | "reglas" | "formato" | "limites" | "funciones";

export interface Section {
  /** null for the preamble before the first heading. */
  title: string | null;
  canonical: Canonical | null;
  /** Raw text, heading line and every line ending included. */
  text: string;
}

export interface BodyModel {
  mode: "guided" | "free";
  /** Spanish explanation when the mode is "free" because of the managed block or an unclosed fence. */
  reason?: string;
  sections: Section[];
  /** The managed block, cut off verbatim (blank lines before it included), or null. */
  block: { text: string } | null;
}

export const CARD_ORDER: readonly Canonical[] = ["rol", "reglas", "formato", "limites", "funciones"];
export const CARD_NAMES: Record<Canonical, string> = {
  rol: "Rol",
  reglas: "Reglas",
  formato: "Formato de salida",
  limites: "Límites",
  funciones: "Funciones",
};

// Marker lines of the managed block. This is file data and is never shown as interface text.
const BLOCK_START = "<!-- agent-dex:lessons:start (no editar a mano; lo gestiona el Gimnasio) -->";
const BLOCK_END = "<!-- agent-dex:lessons:end -->";

export const MAX_EDIT_BYTES = 256 * 1024;
export const SOFT_LIMIT_CHARS = 8000;

const ALIASES: Record<string, Canonical> = {
  rol: "rol",
  role: "rol",
  reglas: "reglas",
  rules: "reglas",
  "formato de salida": "formato",
  "output format": "formato",
  limites: "limites",
  limits: "limites",
  funciones: "funciones",
  capabilities: "funciones",
};

// Exactly the characters for which Python 3 `str.isspace()` is true (checked over 0..0x10FFFF). The server
// uses str.strip()/split() for headings, aliases and fence closers; JS `trim()` and `\s` differ (U+001C-U+001F,
// U+0085, U+FEFF), so every decision that mirrors the server goes through these helpers.
const PY_WS = "[\\t-\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]";
const PY_LEADING = new RegExp(`^${PY_WS}+`);
const PY_TRAILING = new RegExp(`${PY_WS}+$`);
const PY_RUN = new RegExp(`${PY_WS}+`);

export const pyLstrip = (text: string): string => text.replace(PY_LEADING, "");
export const pyRstrip = (text: string): string => text.replace(PY_TRAILING, "");
export const pyStrip = (text: string): string => pyRstrip(pyLstrip(text));
export const pySplitWords = (text: string): string[] => pyStrip(text).split(PY_RUN).filter((w) => w !== "");

const FENCE = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/;

function linesOf(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+/g) ?? [];
}

function contentOf(line: string): string {
  if (line.endsWith("\r\n")) return line.slice(0, -2);
  if (line.endsWith("\n")) return line.slice(0, -1);
  return line;
}

function detectEol(text: string): string {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const lf = (text.match(/\n/g) ?? []).length - crlf;
  return crlf > lf ? "\r\n" : "\n";
}

function canonicalOf(title: string): Canonical | null {
  const plain = pyStrip(title).toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
  return ALIASES[pySplitWords(plain).join(" ")] ?? null;
}

interface Scanned {
  line: string;
  fenced: boolean;
}

function scan(text: string): { lines: Scanned[]; openFence: boolean } {
  const lines: Scanned[] = [];
  let fence: string | null = null;
  for (const line of linesOf(text)) {
    const m = FENCE.exec(contentOf(line));
    if (fence === null) {
      if (m && !(m[1]![0] === "`" && m[2]!.includes("`"))) {
        fence = m[1]!;
        lines.push({ line, fenced: true });
      } else {
        lines.push({ line, fenced: false });
      }
    } else {
      lines.push({ line, fenced: true });
      if (m && m[1]![0] === fence[0] && m[1]!.length >= fence.length && pyStrip(m[2]!) === "") fence = null;
    }
  }
  return { lines, openFence: fence !== null };
}

function splitSections(text: string): Section[] {
  const sections: Section[] = [];
  let current: string[] = [];
  let title: string | null = null;
  let started = false;
  const flush = () => {
    const t = current.join("");
    if (started) sections.push({ title, canonical: canonicalOf(title!), text: t });
    else if (t) sections.push({ title: null, canonical: "rol", text: t });
  };
  for (const { line, fenced } of scan(text).lines) {
    if (!fenced && contentOf(line).startsWith("## ")) {
      flush();
      current = [line];
      title = pyStrip(contentOf(line).slice(3));
      started = true;
    } else {
      current.push(line);
    }
  }
  flush();
  return sections;
}

const withPreamble = (sections: Section[]): Section[] =>
  sections.length > 0 ? sections : [{ title: null, canonical: "rol", text: "" }];

const markerOf = (line: string): "start" | "end" | null => {
  const c = contentOf(line).replace(/[ \t]+$/, "");
  return c === BLOCK_START ? "start" : c === BLOCK_END ? "end" : null;
};

/** True when any line of the text is a marker line of the managed block (fenced or not). */
export function hasManagedMarkers(body: string): boolean {
  return linesOf(body).some((l) => markerOf(l) !== null);
}

function free(body: string, reason: string): BodyModel {
  return { mode: "free", reason, sections: withPreamble(splitSections(body)), block: null };
}

export function splitBody(body: string): BodyModel {
  const { lines, openFence } = scan(body);
  const starts: number[] = []; // line indexes
  const ends: number[] = [];
  let fencedMarkers = 0;
  lines.forEach(({ line, fenced }, i) => {
    const kind = markerOf(line);
    if (!kind) return;
    if (fenced) fencedMarkers++;
    else (kind === "start" ? starts : ends).push(i);
  });
  if (fencedMarkers > 0) return free(body, MSG.instrBlockInFence);
  if (starts.length > 1 || ends.length > 1) return free(body, MSG.instrBlockDuplicated);
  if (starts.length === 1 && ends.length === 0) return free(body, MSG.instrBlockNoEnd);
  if (starts.length === 0 && ends.length === 1) return free(body, MSG.instrBlockNoStart);
  if (openFence) return free(body, MSG.instrOpenFence);
  if (starts.length === 0) return { mode: "guided", sections: withPreamble(splitSections(body)), block: null };

  const startAt = starts[0]!;
  const endAt = ends[0]!;
  if (endAt < startAt) return free(body, MSG.instrBlockReversed);
  const after = lines.slice(endAt + 1).map((l) => l.line).join("");
  if (pyStrip(after) !== "") return free(body, MSG.instrBlockNotLast);
  // Cut at the blank lines that precede the start marker, so the block keeps its own separator.
  let cut = startAt;
  while (cut > 0 && pyStrip(contentOf(lines[cut - 1]!.line)) === "") cut--;
  const prefix = lines.slice(0, cut).map((l) => l.line).join("");
  const blockText = lines.slice(cut).map((l) => l.line).join("");
  return { mode: "guided", sections: withPreamble(splitSections(prefix)), block: { text: blockText } };
}

export function joinBody(model: BodyModel): string {
  return model.sections.map((s) => s.text).join("") + (model.block?.text ?? "");
}

/** The Instrucciones tab starts in free text when the model is free or the body has text but no headings. */
export function opensInFreeText(body: string): boolean {
  const m = splitBody(body);
  if (m.mode === "free") return true;
  return pyStrip(body) !== "" && !m.sections.some((s) => s.title !== null);
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

/** Index of the section that backs a card, or -1 when the card has no section yet. */
function cardIndex(model: BodyModel, canonical: Canonical): number {
  const { sections } = model;
  if (canonical === "rol") {
    const pre = sections.findIndex((s) => s.title === null);
    if (pre >= 0 && pyStrip(sections[pre]!.text) !== "") return pre;
    const heading = sections.findIndex((s) => s.title !== null && s.canonical === "rol");
    if (heading >= 0) return heading;
    return pre;
  }
  return sections.findIndex((s) => s.canonical === canonical);
}

const headingLine = (text: string): string => /^[^\n]*\n?/.exec(text)![0];

export function cardContent(model: BodyModel, canonical: Canonical): string {
  const i = cardIndex(model, canonical);
  if (i < 0) return "";
  const s = model.sections[i]!;
  return s.title === null ? s.text : s.text.slice(headingLine(s.text).length);
}

export interface CardInfo {
  canonical: Canonical;
  name: string;
  present: boolean;
  content: string;
}

export function cardsOf(model: BodyModel): CardInfo[] {
  return CARD_ORDER.map((canonical) => ({
    canonical,
    name: CARD_NAMES[canonical],
    present: cardIndex(model, canonical) >= 0,
    content: cardContent(model, canonical),
  }));
}

export interface OtherSection {
  index: number;
  title: string;
  /** Up to three non-empty lines under the heading. */
  preview: string;
}

export function otherSections(model: BodyModel): OtherSection[] {
  const mapped = new Set(CARD_ORDER.map((c) => cardIndex(model, c)));
  const out: OtherSection[] = [];
  model.sections.forEach((s, index) => {
    if (s.title === null || mapped.has(index)) return;
    const lines = s.text
      .slice(headingLine(s.text).length)
      .split(/\r?\n/)
      .map((l) => pyStrip(l))
      .filter(Boolean)
      .slice(0, 3)
      .map((l) => ([...l].length > 120 ? [...l].slice(0, 120).join("") + "…" : l));
    out.push({ index, title: s.title, preview: lines.join("\n") });
  });
  return out;
}

/** Port of the server's `_blank_separated`: the text followed by the line endings needed to end on a blank line. */
function blankSeparated(text: string, eol: string): string {
  if (text === "") return "";
  // A trailing lone CR already ends the line; add the eol only when no break character ends the text.
  let out = /[\r\n]$/.test(text) ? text : text + eol;
  const lines = linesOf(out);
  if (contentOf(lines[lines.length - 1]!) !== "") out += eol;
  return out;
}

/**
 * Re-splits the edited text before the block. A structural change (typed marker, unclosed fence) yields the
 * free model; otherwise the block is carried over untouched, so its text stays byte-identical.
 */
function rebuild(model: BodyModel, prefix: string): BodyModel {
  const block = model.block;
  const next = splitBody(prefix + (block?.text ?? ""));
  if (next.mode === "free") return next;
  return { mode: "guided", sections: withPreamble(splitSections(prefix)), block };
}

/**
 * Replaces ONLY the content under one card's heading. The heading line is kept verbatim; new text takes the
 * body's dominant line ending; every other section and the managed block stay byte-identical.
 */
export function editCard(model: BodyModel, canonical: Canonical, newContent: string): BodyModel {
  if (model.mode === "free") return model;
  const eol = detectEol(joinBody(model));
  const typed = newContent.replace(/\r\n|\n/g, eol);
  const i = cardIndex(model, canonical);
  const sections = model.sections.slice();
  if (i < 0) {
    if (newContent === "") return model;
    const prefix = blankSeparated(sections.map((s) => s.text).join(""), eol);
    const added = `## ${CARD_NAMES[canonical]}${eol}${typed}${typed.endsWith("\n") ? "" : eol}`;
    return rebuild(model, prefix + added);
  }
  const sec = sections[i]!;
  if (newContent === "") {
    if (sec.title === null) sections[i] = { ...sec, text: "" };
    else sections.splice(i, 1);
  } else {
    const following = i < sections.length - 1 || model.block !== null;
    let heading = sec.title === null ? "" : headingLine(sec.text);
    if (heading !== "" && !heading.endsWith("\n")) heading += eol;
    const content = following && !typed.endsWith("\n") ? typed + eol : typed;
    sections[i] = { ...sec, text: heading + content };
  }
  return rebuild(model, sections.map((s) => s.text).join(""));
}

// ---------------------------------------------------------------------------
// Size hints
// ---------------------------------------------------------------------------

export function countText(text: string): { chars: number; bytes: number } {
  return { chars: [...text].length, bytes: new TextEncoder().encode(text).length };
}

export type SizeStatus = "ok" | "long" | "too-large";

export function sizeStatus(text: string): SizeStatus {
  const { chars, bytes } = countText(text);
  if (bytes > MAX_EDIT_BYTES) return "too-large";
  return chars > SOFT_LIMIT_CHARS ? "long" : "ok";
}

// ---------------------------------------------------------------------------
// Container helpers
// ---------------------------------------------------------------------------

export const instruccionesKey = (agentId: string): string => `instrucciones-${agentId}`;

export const instruccionesChangeToAction = (body: string): EditorAction => ({ type: "edit/body", body });
