import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, initToken } from "../../api";
import {
  checkExternal,
  diffDraft,
  duplicateAgent,
  getAgent,
  getCatalog,
  getMemory,
  getVersion,
  labelVersion,
  listSkills,
  listVersions,
  putMemory,
  revertVersion,
  saveAgent,
  startTestSession,
  validateDraft,
} from "./estudioApi";
import {
  StudioError,
  toDraftFrontmatter,
  type DraftFrontmatter,
  type AgentDocOut,
  isBackupFailed,
  isConfirmationRequired,
  isConflict,
  isInvalid,
  isLocked,
  isNotFound,
  isReadOnly,
  isTooLarge,
} from "./studioTypes";
import {
  ERROR_TEXT_BY_CODE,
  MSG,
  describeError,
  riskLevelLabel,
  riskTitle,
  saved,
  statusText,
  testFinished,
  unsavedChanges,
  validationErrorCount,
} from "./mensajes";

const HASH = "a".repeat(64);

type Call = { url: string; init: RequestInit };
let calls: Call[];

function respond(status: number, body: unknown, raw = false) {
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const text = raw ? (body as string) : JSON.stringify(body);
    return new Response(text, { status, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
}

async function failure(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (e) {
    return e;
  }
  throw new Error("expected the call to fail");
}

beforeEach(() => {
  calls = [];
  vi.stubGlobal("window", { location: { hash: "#t=tok123", pathname: "/" } });
  vi.stubGlobal("history", { replaceState: () => undefined });
  vi.stubGlobal("sessionStorage", { setItem: () => undefined, getItem: () => null });
  initToken();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("saveAgent", () => {
  it("sends base_hash, PUT, JSON and the token, omitting undefined keys", async () => {
    respond(200, { hash: HASH, version_id: "v1", agent_id: "x" });
    const out = await saveAgent("agent-1", {
      base_hash: HASH,
      body: "hola",
      note: undefined,
      typed_name: undefined,
      confirmed_risks: [],
    });
    expect(out.version_id).toBe("v1");
    const call = calls[0]!;
    expect(call.url).toBe("/api/studio/agents/agent-1");
    expect(call.init.method).toBe("PUT");
    const headers = call.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer tok123");
    expect(headers["Content-Type"]).toBe("application/json");
    const sent = JSON.parse(call.init.body as string);
    expect(sent).toEqual({ base_hash: HASH, body: "hola", confirmed_risks: [] });
    expect("note" in sent).toBe(false);
    expect("frontmatter" in sent).toBe(false);
  });
});

describe("paths", () => {
  it("encodes ids and version ids", async () => {
    respond(200, {});
    await getAgent("a/b c");
    await getVersion("a/b c", "v/1 2");
    await listVersions("a/b c");
    expect(calls.map((c) => c.url)).toEqual([
      "/api/studio/agents/a%2Fb%20c",
      "/api/studio/agents/a%2Fb%20c/versions/v%2F1%202",
      "/api/studio/agents/a%2Fb%20c/versions",
    ]);
  });

  it("uses the documented methods and bodies", async () => {
    respond(200, {});
    await getCatalog();
    await validateDraft("i", { frontmatter: { name: "n" }, body: "b" });
    await diffDraft("i", { body: "b" });
    await diffDraft("i", { body: "b" }, "v1");
    await revertVersion("i", "v", { base_hash: HASH, confirmed_risks: ["r"] });
    await labelVersion("i", "v", null);
    await checkExternal("i", HASH);
    await duplicateAgent("i", { scope: "user", new_name: "x-mio" });
    await getMemory("i");
    await putMemory("i", { base_hash: HASH, lessons: [{ text: "t", active: true }] });
    const view = calls.map((c) => `${c.init.method} ${c.url}`);
    expect(view).toEqual([
      "GET /api/studio/catalog",
      "POST /api/studio/agents/i/validate",
      "POST /api/studio/agents/i/diff",
      "POST /api/studio/agents/i/diff",
      "POST /api/studio/agents/i/versions/v/revert",
      "PATCH /api/studio/agents/i/versions/v",
      `GET /api/studio/agents/i/external?known_hash=${HASH}`,
      "POST /api/studio/agents/i/duplicate",
      "GET /api/studio/agents/i/memory",
      "PUT /api/studio/agents/i/memory",
    ]);
    expect(JSON.parse(calls[2]!.init.body as string)).toEqual({ body: "b" });
    expect(JSON.parse(calls[3]!.init.body as string)).toEqual({ body: "b", against: "v1" });
    expect(JSON.parse(calls[5]!.init.body as string)).toEqual({ label: null });
    expect(JSON.parse(calls[7]!.init.body as string)).toEqual({ scope: "user", new_name: "x-mio" });
    expect(JSON.parse(calls[9]!.init.body as string)).toEqual({
      base_hash: HASH,
      lessons: [{ text: "t", active: true }],
    });
    expect(calls[0]!.init.body).toBeUndefined();
  });
});

describe("error mapping", () => {
  const save = () => saveAgent("i", { base_hash: HASH, confirmed_risks: [] });

  it("409 conflict carries the current hash and file", async () => {
    respond(409, { code: "conflict", message: "cambió", details: { current_hash: "abc", current_file: "x" } });
    const e = await failure(save);
    expect(e).toBeInstanceOf(StudioError);
    expect(isConflict(e)).toBe(true);
    if (isConflict(e)) {
      expect(e.currentHash).toBe("abc");
      expect(e.currentFile).toBe("x");
    }
  });

  it("428 carries risks and typed-name hints", async () => {
    const risks = [{ id: "tool:Bash", text: "Podrá ejecutar comandos en tu ordenador.", level: "high" }];
    respond(428, {
      code: "confirmation_required",
      message: "m",
      details: { risks, missing: ["tool:Bash"], needs_typed_name: true },
    });
    const e = await failure(save);
    expect(isConfirmationRequired(e)).toBe(true);
    if (isConfirmationRequired(e)) {
      expect(e.risks).toEqual(risks);
      expect(e.missing).toEqual(["tool:Bash"]);
      expect(e.needsTypedName).toBe(true);
    }
    expect(isConflict(e)).toBe(false);
  });

  it("422 carries the error list", async () => {
    respond(422, { code: "invalid", message: "m", details: { errors: ["Falta el nombre."] } });
    const e = await failure(save);
    expect(isInvalid(e)).toBe(true);
    if (isInvalid(e)) expect(e.errors).toEqual(["Falta el nombre."]);
  });

  it("maps the other statuses", async () => {
    const cases: [number, string, (e: unknown) => boolean][] = [
      [403, "read_only", isReadOnly],
      [423, "locked", isLocked],
      [413, "too_large", isTooLarge],
      [404, "not_found", isNotFound],
      [500, "backup_failed", isBackupFailed],
    ];
    for (const [status, code, guard] of cases) {
      respond(status, { code, message: "m", details: {} });
      const e = await failure(save);
      expect(guard(e), code).toBe(true);
      expect((e as StudioError).status).toBe(status);
    }
  });

  it("falls back to generic Spanish for non-studio bodies", async () => {
    respond(500, { detail: "boom" });
    const e = (await failure(save)) as StudioError;
    expect(e).toBeInstanceOf(StudioError);
    expect(e.message).toMatch(/servidor/i);
    expect(e.message).not.toContain("boom");

    respond(404, { detail: "Not Found" });
    const nf = await failure(save);
    expect(isNotFound(nf)).toBe(true);
  });

  it("handles empty and non-JSON bodies", async () => {
    respond(502, "<html>bad gateway</html>", true);
    const e = (await failure(save)) as StudioError;
    expect(e).toBeInstanceOf(StudioError);
    expect(e.message).not.toContain("html");
    expect(describeError(e).length).toBeGreaterThan(0);
    respond(403, "", true);
    const r = await failure(save);
    expect(describeError(r)).toMatch(/[a-záéíóú]/i);
  });
});

describe("describeError", () => {
  it("explains a network failure", () => {
    expect(describeError(new TypeError("Failed to fetch"))).toBe("No se pudo conectar con el servidor local.");
  });

  it("never shows absolute paths", () => {
    const samples = [
      "falló en C:\\Users\\bob\\x.md",
      "falló en \\\\server\\share\\x.md",
      "falló en /home/bob/.claude/agents/x.md",
      "falló en d:/data/x.md",
    ];
    for (const m of samples) {
      for (const e of [new Error(m), new ApiError(500, m), new StudioError(500, "internal", m, {})]) {
        const text = describeError(e);
        expect(text).not.toMatch(/bob|C:\\|server\\share|\/home|d:\//);
      }
    }
    expect(describeError(new ApiError(400, "falló en C:\\Users\\bob\\x.md"))).toContain("<ruta>");
  });

  it("returns Spanish text for unknown values and every API code", () => {
    expect(describeError(undefined).length).toBeGreaterThan(0);
    expect(describeError("raw string").length).toBeGreaterThan(0);
    const codes = [
      "read_only", "forbidden_for_source", "path_not_allowed", "not_found", "conflict", "name_taken",
      "too_large", "invalid", "locked", "confirmation_required", "backup_failed", "editor_error", "internal",
    ];
    for (const code of codes) {
      expect(ERROR_TEXT_BY_CODE[code], code).toBeTruthy();
      const text = describeError(new StudioError(500, code, "", {}));
      expect(text.length, code).toBeGreaterThan(0);
      expect(text, code).not.toMatch(/\b(hash|exception|null|undefined)\b/i);
    }
  });

  it("labels risks and levels", () => {
    expect(riskLevelLabel("normal")).toBe("Normal");
    expect(riskLevelLabel("high")).toBe("Alto");
    expect(riskLevelLabel("extreme")).toBe("Extremo");
    expect(riskTitle({ id: "a", text: "Podrá crear y modificar archivos.", level: "high" })).toContain(
      "Podrá crear y modificar archivos.",
    );
  });
});

describe("frontmatter whitelist", () => {
  const dirty = {
    name: "n",
    tools: null,
    skills: undefined,
    extra_keys: ["x"],
    other: 1,
  } as unknown as DraftFrontmatter;

  it("sends only whitelisted keys from validate, diff and save", async () => {
    respond(200, {});
    await validateDraft("i", { frontmatter: dirty });
    await diffDraft("i", { frontmatter: dirty }, "v1");
    await saveAgent("i", { base_hash: HASH, frontmatter: dirty, confirmed_risks: [] });
    for (const c of calls) {
      const sent = JSON.parse(c.init.body as string);
      expect(sent.frontmatter).toEqual({ name: "n", tools: null });
    }
  });

  it("toDraftFrontmatter yields exactly the six keys and keeps tools null", () => {
    const fm: AgentDocOut["frontmatter"] = {
      name: "a",
      description: "d",
      model: null,
      color: "red",
      tools: null,
      skills: ["s"],
      extra_keys: ["k"],
    };
    const out = toDraftFrontmatter(fm);
    expect(Object.keys(out).sort()).toEqual(["color", "description", "model", "name", "skills", "tools"]);
    expect(out.tools).toBeNull();
  });

  it("the read-side frontmatter is rejected by the Draft type", () => {
    const fm: AgentDocOut["frontmatter"] = {
      name: "a", description: "d", model: null, color: null, tools: null, skills: [], extra_keys: [],
    };
    // @ts-expect-error extra_keys must not be accepted in a draft
    const bad: DraftFrontmatter = fm;
    expect(bad).toBeDefined();
  });
});

describe("more error cases", () => {
  const save = () => saveAgent("i", { base_hash: HASH, confirmed_risks: [] });

  it("isBackupFailed on a 500 only", async () => {
    respond(500, { code: "backup_failed", message: "m", details: {} });
    expect(isBackupFailed(await failure(save))).toBe(true);
    expect(isBackupFailed(new StudioError(409, "conflict", "m"))).toBe(false);
    expect(isBackupFailed(new StudioError(200, "backup_failed", "m"))).toBe(false);
  });

  it("a 200 with a non-JSON body gives a generic Spanish message, not a connection failure", async () => {
    respond(200, "<html>", true);
    const e = await failure(save);
    expect(e).toBeInstanceOf(SyntaxError);
    const text = describeError(e);
    expect(text).toBe(MSG.genericError);
    expect(text).not.toBe(MSG.network);
  });

  it("invalid uses the server-sent message when present", () => {
    const withErrors = new StudioError(422, "invalid", "m", { errors: ["Falta el nombre."] });
    expect(describeError(withErrors)).toBe("Falta el nombre.");
    expect(describeError(new StudioError(422, "invalid", "m", {}))).toBe(ERROR_TEXT_BY_CODE.invalid);
  });

  it("428 asks for the exact name only when needed", () => {
    const typed = new StudioError(428, "confirmation_required", "m", { needs_typed_name: true });
    expect(describeError(typed)).toBe(MSG.confirmTypedNamePrompt);
    const byMessage = new StudioError(428, "confirmation_required", "Para este cambio escribe el nombre exacto del agente.", {});
    expect(describeError(byMessage)).toBe(MSG.confirmTypedNamePrompt);
    expect(describeError(new StudioError(428, "confirmation_required", "m", {}))).toBe(
      ERROR_TEXT_BY_CODE.confirmation_required,
    );
  });
});

describe("startTestSession", () => {
  const body = {
    frontmatter: { name: "revisor", description: "d", model: null, tools: ["Read"] },
    body: "B",
    prompt: "Hola",
    max_budget_usd: 0.25,
    max_turns: 5,
    confirmed: true as const,
  };

  it("POSTs to the encoded test-sessions path with the token and returns the typed response", async () => {
    respond(200, { session_id: "s1", max_budget_usd: 0.25, max_turns: 5, tools: ["Read"], draft: true, model: "haiku" });
    const out = await startTestSession("a/b c", body);
    expect(out).toEqual({ session_id: "s1", max_budget_usd: 0.25, max_turns: 5, tools: ["Read"], draft: true, model: "haiku" });
    expect(out.model).toBe("haiku");
    const call = calls[0]!;
    expect(call.url).toBe("/api/studio/agents/a%2Fb%20c/test-sessions");
    expect(call.init.method).toBe("POST");
    expect((call.init.headers as Record<string, string>).Authorization).toBe("Bearer tok123");
    expect(JSON.parse(call.init.body as string)).toEqual(body);
  });

  it("drops undefined keys and any frontmatter key outside the editable ones", async () => {
    respond(200, {});
    await startTestSession("i", { ...body, max_budget_usd: undefined, frontmatter: { ...body.frontmatter, extra_keys: ["x"] } as never });
    const sent = JSON.parse(calls[0]!.init.body as string);
    expect("max_budget_usd" in sent).toBe(false);
    expect("extra_keys" in sent.frontmatter).toBe(false);
  });

  it("maps 400, 422, 404 and 429 to StudioError with their codes", async () => {
    for (const [status, code] of [
      [400, "confirmation_required"],
      [422, "invalid"],
      [404, "not_found"],
      [429, "too_many_tests"],
    ] as const) {
      respond(status, { code, message: "m", details: {} });
      const e = await failure(() => startTestSession("i", body));
      expect(e).toBeInstanceOf(StudioError);
      expect((e as StudioError).status).toBe(status);
      expect((e as StudioError).code).toBe(code);
    }
  });

  it("a network failure stays a TypeError", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    expect(await failure(() => startTestSession("i", body))).toBeInstanceOf(TypeError);
  });
});

describe("project rule: no unbuilt features in texts", () => {
  // Allowed words: none.
  const forbidden = /gimnasio|creador|exportar|genera/i;

  it("no string of the catalogue mentions unbuilt features", () => {
    const texts: string[] = [
      ...Object.values(MSG),
      ...Object.values(ERROR_TEXT_BY_CODE),
      unsavedChanges(0), unsavedChanges(1), unsavedChanges(3),
      validationErrorCount(1), validationErrorCount(2),
      saved(), testFinished(0.03),
      ...[400, 401, 403, 404, 409, 413, 422, 423, 428, 500, 418].map(statusText),
      riskLevelLabel("normal"), riskLevelLabel("high"), riskLevelLabel("extreme"),
    ];
    expect(texts.length).toBeGreaterThan(30);
    for (const t of texts) expect(t, t).not.toMatch(forbidden);
  });

  it("empty states do not promise missing features", () => {
    expect(MSG.emptyNoAgents).toBe("Aún no tienes agentes. Captura uno desde el Glosario.");
    expect(MSG.emptyNoSkillsAction).toBe("Elegir skills instaladas");
  });
});

describe("listSkills", () => {
  it("asks for installed skills with the query encoded", async () => {
    respond(200, []);
    await listSkills("a b&c=d/é");
    await listSkills("");
    expect(calls.map((c) => c.url)).toEqual([
      "/api/studio/skills?q=a%20b%26c%3Dd%2F%C3%A9&source=installed",
      "/api/studio/skills?q=&source=installed",
    ]);
    expect(calls[0]!.init.method).toBe("GET");
  });

  it("returns the typed list and drops malformed entries", async () => {
    const ok = {
      name: "x",
      description: "d",
      scope: "user",
      plugin: null,
      installed: true,
      needs_attention: true,
      attention: ["scripts"],
      files: ["SKILL.md"],
    };
    respond(200, [ok, { nope: 1 }, null]);
    expect(await listSkills("x")).toEqual([ok]);
    respond(200, { not: "a list" });
    expect(await listSkills("x")).toEqual([]);
  });

  it("maps failures through StudioError", async () => {
    respond(500, { code: "internal", message: "boom", details: {} });
    const e = await failure(() => listSkills("x"));
    expect(e).toBeInstanceOf(StudioError);
    expect((e as StudioError).status).toBe(500);
  });
});
