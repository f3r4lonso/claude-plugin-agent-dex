// Types mirroring the /api/studio routes (api/src/agent_dex/studio_api.py is the source of truth).

export type Scope = "user" | "project" | "plugin";
export type RiskLevel = "normal" | "high" | "extreme";

export interface Frontmatter {
  name: string;
  description: string;
  model: string | null;
  color: string | null;
  /** null = the key is absent, so the agent inherits every tool. */
  tools: string[] | null;
  skills: string[];
  extra_keys: string[];
}

export interface AgentDocOut {
  id: string;
  scope: string;
  editable: boolean;
  read_only_reason: string | null;
  display_path: string;
  hash: string;
  mtime: number;
  frontmatter: Frontmatter;
  body: string;
  sections: Array<Record<string, unknown>>;
  managed_blocks: Record<string, string>;
  warnings: string[];
}

/** Form fields of a draft. A key that is not present is left untouched by the server. */
export interface DraftFrontmatter {
  name?: string | null;
  description?: string | null;
  model?: string | null;
  color?: string | null;
  tools?: string[] | null;
  skills?: string[] | null;
  /** Read-side only: never part of a draft (the API answers 422). Typed `never` so a doc's frontmatter is rejected. */
  extra_keys?: never;
}

export const DRAFT_FRONTMATTER_KEYS = ["name", "description", "model", "color", "tools", "skills"] as const;

/** The editable fields of a read-side frontmatter; `tools: null` is kept as null. */
export function toDraftFrontmatter(fm: Pick<Frontmatter, (typeof DRAFT_FRONTMATTER_KEYS)[number]>): DraftFrontmatter {
  return {
    name: fm.name,
    description: fm.description,
    model: fm.model,
    color: fm.color,
    tools: fm.tools,
    skills: fm.skills,
  };
}

export interface Draft {
  frontmatter?: DraftFrontmatter;
  body?: string;
}

/** Body of POST /agents/{id}/test-sessions. `confirmed` is always literally true: the UI never sends it otherwise. */
export interface TestSessionRequest {
  frontmatter: { name: string; description: string; model: string | null; tools: string[] | null };
  body: string;
  prompt: string;
  max_budget_usd?: number | undefined;
  max_turns?: number | undefined;
  confirmed: true;
}

export interface TestSessionOut {
  session_id: string;
  max_budget_usd: number;
  max_turns: number;
  /** Effective tools of the test (the declared ones limited to the safe read-only set). */
  tools: string[];
  draft: true;
  /** The model the server actually passes to the SDK; null when the session default applies. */
  model: string | null;
}

export interface ValidateOut {
  ok: boolean;
  errors: string[];
  warnings: string[];
  rendered_file: string;
}

export interface Risk {
  id: string;
  text: string;
  level: RiskLevel | string;
}

export interface DiffOut {
  changes: string[];
  hunks: string[];
  risks: Risk[];
  needs_confirmation: boolean;
}

export interface SaveRequest extends Draft {
  base_hash: string;
  note?: string;
  confirmed_risks: string[];
  typed_name?: string;
}

export interface SaveOut {
  hash: string;
  version_id: string;
  /** The agent's resource id after the write (a rename changes it). */
  agent_id: string;
}

export interface RevertRequest {
  base_hash: string;
  confirmed_risks: string[];
  typed_name?: string;
}

export interface VersionMeta {
  id: string;
  at: number;
  source: string;
  note: string;
  hash: string;
  label: string | null;
  ref: string | null;
  size: number;
}

export interface VersionOut {
  meta: VersionMeta;
  content: string;
}

export interface Lesson {
  id: string;
  text: string;
  round: number | null;
  active: boolean;
}

export interface LessonInput {
  text: string;
  active?: boolean;
}

export interface MemoryOut {
  lessons: Lesson[];
  block_hash: string;
  /** Hash of the whole file: the base_hash a memory PUT needs. */
  hash: string;
  warnings: string[];
}

export interface MemoryRequest {
  base_hash: string;
  lessons: LessonInput[];
  ref?: string;
  note?: string;
}

export interface ExternalOut {
  changed: boolean;
  current_hash: string;
}

export interface DuplicateRequest {
  scope: "user" | "project";
  new_name: string;
  confirmed_risks?: string[];
  typed_name?: string;
}

export interface DuplicateOut {
  id: string;
}

export interface CatalogTool {
  name: string;
  risk: string;
  grants: string;
  readonly: boolean;
}

export interface Catalog {
  verified_on: string;
  sources: string[];
  tools: CatalogTool[];
  mcp_rule: Record<string, unknown>;
  models: Record<string, unknown>;
  colors: string[];
  permission_modes: Array<Record<string, unknown>>;
  name_rule: Record<string, unknown>;
  fields: Array<Record<string, unknown>>;
}

/** One entry of GET /skills (installed skills found by discovery). `files` are relative names only. */
export interface InstalledSkill {
  name: string;
  description: string;
  scope: Scope | string;
  plugin: string | null;
  installed: true;
  needs_attention: boolean;
  /** Tokens: "scripts" | "hooks" | "tools" | "links" | "incomplete"; unknown ones may appear. */
  attention: string[];
  files: string[];
}

export interface StudioErrorBody {
  code: string;
  message: string;
  details: Record<string, unknown>;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function risks(value: unknown): Risk[] {
  if (!Array.isArray(value)) return [];
  const out: Risk[] = [];
  for (const item of value) {
    if (item && typeof item === "object") {
      const r = item as Record<string, unknown>;
      if (typeof r.id === "string" && typeof r.text === "string") {
        out.push({ id: r.id, text: r.text, level: typeof r.level === "string" ? r.level : "normal" });
      }
    }
  }
  return out;
}

/** Error of a /api/studio call. The optional fields are read from `details` when present. */
export class StudioError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;
  /** 409 conflict: hash and text of the file as it is now. */
  readonly currentHash: string | null;
  readonly currentFile: string | null;
  /** 428: risks to confirm, the ids still missing, and whether the agent name must be typed. */
  readonly risks: Risk[];
  readonly missing: string[];
  readonly needsTypedName: boolean;
  /** 422: validation messages. */
  readonly errors: string[];

  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = "StudioError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.currentHash = typeof details.current_hash === "string" ? details.current_hash : null;
    this.currentFile = typeof details.current_file === "string" ? details.current_file : null;
    this.risks = risks(details.risks);
    this.missing = strings(details.missing);
    this.needsTypedName = details.needs_typed_name === true;
    this.errors = strings(details.errors);
  }
}

const is = (e: unknown): e is StudioError => e instanceof StudioError;

export const isConflict = (e: unknown): e is StudioError => is(e) && e.status === 409 && e.code === "conflict";
export const isConfirmationRequired = (e: unknown): e is StudioError => is(e) && e.status === 428;
export const isReadOnly = (e: unknown): e is StudioError => is(e) && e.status === 403 && e.code === "read_only";
export const isLocked = (e: unknown): e is StudioError => is(e) && e.status === 423;
export const isBackupFailed = (e: unknown): e is StudioError => is(e) && e.status === 500 && e.code === "backup_failed";
export const isTooLarge = (e: unknown): e is StudioError => is(e) && e.status === 413;
export const isInvalid = (e: unknown): e is StudioError => is(e) && e.status === 422;
export const isNotFound = (e: unknown): e is StudioError => is(e) && e.status === 404;
