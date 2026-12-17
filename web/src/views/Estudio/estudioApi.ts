// Typed client for /api/studio. Sibling of `api()`: same token and headers, but errors become StudioError.
import { getToken } from "../../api";
import { statusText } from "./mensajes";
import {
  DRAFT_FRONTMATTER_KEYS,
  StudioError,
  type AgentDocOut,
  type Catalog,
  type DiffOut,
  type Draft,
  type DuplicateOut,
  type DuplicateRequest,
  type ExternalOut,
  type InstalledSkill,
  type MemoryOut,
  type MemoryRequest,
  type RevertRequest,
  type SaveOut,
  type SaveRequest,
  type TestSessionOut,
  type TestSessionRequest,
  type ValidateOut,
  type VersionMeta,
  type VersionOut,
} from "./studioTypes";

const BASE = "/api/studio";

function asStudioBody(data: unknown): { code: string; message: string; details: Record<string, unknown> } | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (typeof d.code !== "string" || typeof d.message !== "string") return null;
  const details = d.details && typeof d.details === "object" && !Array.isArray(d.details) ? d.details : {};
  return { code: d.code, message: d.message, details: details as Record<string, unknown> };
}

async function toError(res: Response): Promise<StudioError> {
  let data: unknown = null;
  try {
    data = JSON.parse(await res.text());
  } catch {
    /* empty or non-JSON body */
  }
  const body = asStudioBody(data);
  if (body) return new StudioError(res.status, body.code, body.message, body.details);
  return new StudioError(res.status, "http_error", statusText(res.status), {});
}

/** Like `api()`, but throws StudioError. Network failures stay a TypeError (see describeError). */
export async function studioFetch<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${getToken() ?? ""}` };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(path, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!res.ok) throw await toError(res);
  return (await res.json()) as T;
}

/** Only the six editable keys, whatever object is passed (e.g. a read-side frontmatter), without undefined. */
function draftFrontmatter(fm: object): Record<string, unknown> {
  const src = fm as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of DRAFT_FRONTMATTER_KEYS) {
    if (src[key] !== undefined) out[key] = src[key];
  }
  return out;
}

/** Copy without keys whose value is undefined: the API rejects unknown keys and ignores nothing. */
function compact<T extends object>(value: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (v === undefined) continue;
    out[k] = k === "frontmatter" && v && typeof v === "object" ? draftFrontmatter(v) : v;
  }
  return out as T;
}

const agentPath = (id: string) => `${BASE}/agents/${encodeURIComponent(id)}`;
const versionPath = (id: string, vid: string) => `${agentPath(id)}/versions/${encodeURIComponent(vid)}`;

export const getAgent = (id: string) => studioFetch<AgentDocOut>(agentPath(id));

export const getCatalog = () => studioFetch<Catalog>(`${BASE}/catalog`);

export const validateDraft = (id: string, draft: Draft) =>
  studioFetch<ValidateOut>(`${agentPath(id)}/validate`, { method: "POST", body: compact(draft) });

export const diffDraft = (id: string, draft: Draft, against?: string) =>
  studioFetch<DiffOut>(`${agentPath(id)}/diff`, { method: "POST", body: compact({ ...draft, against }) });

export const saveAgent = (id: string, req: SaveRequest) =>
  studioFetch<SaveOut>(agentPath(id), { method: "PUT", body: compact(req) });

/** Starts a chat with the editor's draft. Costs money: callers must have the explicit confirmation (`confirmed: true`). */
export const startTestSession = (id: string, req: TestSessionRequest) =>
  studioFetch<TestSessionOut>(`${agentPath(id)}/test-sessions`, { method: "POST", body: compact(req) });

export const listVersions = (id: string) => studioFetch<VersionMeta[]>(`${agentPath(id)}/versions`);

export const getVersion = (id: string, vid: string) => studioFetch<VersionOut>(versionPath(id, vid));

export const revertVersion = (id: string, vid: string, req: RevertRequest) =>
  studioFetch<SaveOut>(`${versionPath(id, vid)}/revert`, { method: "POST", body: compact(req) });

/** `null` removes the label. */
export const labelVersion = (id: string, vid: string, label: string | null) =>
  studioFetch<{ ok: boolean }>(versionPath(id, vid), { method: "PATCH", body: { label } });

export const checkExternal = (id: string, knownHash: string) =>
  studioFetch<ExternalOut>(`${agentPath(id)}/external?known_hash=${encodeURIComponent(knownHash)}`);

export const duplicateAgent = (id: string, req: DuplicateRequest) =>
  studioFetch<DuplicateOut>(`${agentPath(id)}/duplicate`, { method: "POST", body: compact(req) });

export const getMemory = (id: string) => studioFetch<MemoryOut>(`${agentPath(id)}/memory`);

export const putMemory = (id: string, req: MemoryRequest) =>
  studioFetch<{ hash: string; version_id: string }>(`${agentPath(id)}/memory`, {
    method: "PUT",
    body: compact(req),
  });

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Installed skills matching `q` (empty lists the first 200). Entries without a name are dropped. */
export async function listSkills(q: string): Promise<InstalledSkill[]> {
  const raw = await studioFetch<unknown>(`${BASE}/skills?q=${encodeURIComponent(q)}&source=installed`);
  if (!Array.isArray(raw)) return [];
  const out: InstalledSkill[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    if (typeof r.name !== "string" || r.name === "") continue;
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    out.push({
      name: r.name,
      description: str(r.description),
      scope: str(r.scope),
      plugin: typeof r.plugin === "string" ? r.plugin : null,
      installed: true,
      needs_attention: r.needs_attention === true,
      attention: list(r.attention),
      files: list(r.files),
    });
  }
  return out;
}
