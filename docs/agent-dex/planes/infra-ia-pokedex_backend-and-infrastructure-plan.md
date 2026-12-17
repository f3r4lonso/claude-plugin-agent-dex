# Agent Workbench: backend and infrastructure development plan

Status: proposed architecture, 2026-10-25. Implements [project definition](project-definition.md) with Node.js + strict TypeScript. E0 records the final ADRs before implementation. No dependencies or services are installed by this plan.

## 1. Architecture and responsibilities

One Node process binds only to an explicitly validated loopback address, serves static standalone/embed UI and `/api/v1`, and coordinates domain services. Short-lived evaluator workers are separate processes with no additional listeners. No cloud database, Redis, message broker, container orchestrator or always-on background agent is required.

| Boundary | Responsibility |
|---|---|
| Browser contracts/client/UI | Typed transport and views; no filesystem/process APIs |
| `packages/core` | Resource identity, parsing, bindings, versioned change planning and evaluation state machine |
| `packages/server` | Authenticated HTTP transport, discovery/storage adapters, journal, events and static assets |
| `packages/runner` | Optional verified runtime adapters, OS isolation, tool policy, budget and process-tree lifecycle |
| `apps/web` and host examples | Thin consumers of the public contracts/client/UI |

Node version: choose a currently supported LTS at E0, verify official support/security status and pin the tested version. Use the existing npm/lockfile workflow; packages use ESM and strict TypeScript. Select a small HTTP/schema/parser/test toolchain only after dependency/license review. A built-in Node server is sufficient for the first slice; adding a framework is optional and must solve a demonstrated problem. Do not run arbitrary repository install/build scripts as part of discovery.

The Node module must start without Python. `wai` interoperability, when enabled, is an optional bounded adapter over existing formats or argument-array subprocess calls; no implicit terminal input, credential inspection or permission changes. The new UI must not require legacy reader/chat/task-board features to mount.

```mermaid
flowchart LR
  RH[Trusted React host] --> UI[Reusable React UI]
  HH[HTML or other framework host] --> EF[Local embed page]
  EF --> UI
  UI --> API[Authenticated versioned API]
  API --> CORE[Resource and evaluation core]
  CORE --> SRC[Registered canonical repository files]
  CORE --> STORE[Private JSON records and artifacts]
  CORE --> RUN[Optional isolated runner]
  RUN --> AUD[Separate audit attempt]
```

## 2. Discovery and format adapters

Registration supplies a root in the standalone owner workflow and produces an opaque repository ID. Embedded views select registered IDs; they cannot register arbitrary server paths. The root defaults to the containing application repository, resolved by local launch configuration, with owner confirmation before scanning. The browser cannot reliably infer its server's repository from a page URL.

Start with canonical Workshop `agents/**/*.md` and `skills/*/SKILL.md` directories in explicitly registered roots. Add project-local `.claude/agents`, `.github/agents`, `.agents/skills` and `.codex/agents` adapters incrementally using fixture-verified parsing. Other formats remain unsupported/read-only until an adapter exists. Do not scan the whole drive, parent repositories, user-wide CLI state or client transcripts. Shared `infra` is an optional explicit registered root. Git is not required for discovery and its hooks/config are never executed.

A scan returns coverage, truncation reason, parse errors, adapter version, relative path, content hash, provenance and ownership. Bound file count, depth, total bytes, per-file bytes, duration and concurrent scans; E2 freezes default limits using synthetic fixtures and exposes partial results. Use metadata first and load resource bodies on demand. Ignore `.git`, dependencies, build outputs, vendor code, private state and secret-pattern files. Do not follow symlinks, junctions or Windows reparse points; test both permitted and denied link creation environments, with an explicit unverified gate if containment cannot be tested.

Never infer canonical identity from a matching name or generated-looking header. Use explicit ownership manifests and lineage; equal bytes can be reported but are not sufficient permission to overwrite. Multiple roots can contain an `explorer` without collision. Invalid YAML/TOML is visible as a diagnostic, not executed or silently normalized. Preserve unknown fields, comments where the adapter supports round-trip editing, BOM and line endings; otherwise refuse write support and explain why. Parser parity with existing adapters is a release gate.

## 3. Bindings and resource synchronization

Model a binding as repository/agent ID, skill ID, selected revision policy, optional required flag and provenance. Draft changes combine instructions and bindings into one reviewed plan. The application resolves the complete skill dependency/reference closure and records hashes for evaluation. Cycles, unavailable dependencies and ambiguous references block execution, not library browsing.

Freeze the reference grammar at E2: explicit registered skill IDs and normalized relative asset paths within that skill's registered canonical root. No arbitrary URLs, implicit parent traversal, drive/UNC paths or remote fetches. Apply the same secret exclusions, root/realpath/reparse checks and byte/depth/cycle limits as discovery to every reference before inclusion. External references remain inert text until deliberately imported/reviewed as a separate resource.

Where the canonical format supports a native skill field, an adapter renders it. Otherwise store the relationship in a Workbench-owned sidecar/private registry and include it in explicit exports; do not invent a native field that other clients pretend to honor. Effective-context previews show exactly what Workbench will supply.

Generating adapters and installing into other clients are distinct steps. Previews show all changed canonical, catalogue/inventory and generated files. Only an existing reviewed generator may run as a fixed command; never a script from a discovered skill. The initial module may export a dry-run sync plan instead of performing user-wide writes. Honor the [all-client installation standard](../../../../infra/docs/manuals/shared-resource-installation.md): display generated/installed/runtime-verified/unavailable separately for Claude, Codex, Copilot, Gemini and manual-use clients. No new agent/skill is created in this documentation task.

## 4. Persistence and write consistency

Proposed MVP: human-readable versioned JSON records, content-addressed immutable text/artifact blobs and append-only journal/event segments, with one server writer. This preserves current plain-file portability and avoids an immediate database dependency. Do not store all records in one unbounded JSON array. A storage interface allows later SQLite adoption behind an ADR, migration, dependency review and consistent backup/restore tests; that is not part of the MVP.

Default private data root: `workshop/.workshop-ai/agent-workbench/`, sibling to application repositories and never inside shared/public `infra`. An installed copy outside this workspace must request an explicit private local data location, reject roots inside any registered repository or synchronized share, and expose its location in settings. Repository IDs, not absolute personal paths, appear in portable exports. Existing private notes/conversations are excluded and are not read or migrated in this planning task.

| Record | Mandatory identity / linkage |
|---|---|
| Repository and scan | Opaque ID, explicit root registration, permissions, adapters, scan coverage |
| Resource and revision | Repository ID, kind/path, original bytes hash, parser version, provenance |
| Binding and draft | Agent/skill IDs and revisions, base hash, status, author action and timestamps |
| Task/suite/fixture | Immutable version, objective, allowed context, expected artifacts, rubric/check IDs and split |
| Run and attempt | Frozen resource closure, engine/model evidence, permissions, budgets, source/task versions, status |
| Event/artifact | Attempt ID, monotonic sequence, checksum, safe type, size and private blob reference |
| Audit/feedback/candidate/promotion | Exact evidence IDs, reviewer role, verdict/reason, baseline/candidate versions and approval record |

Writes use per-root locks and optimistic revision checks. Sequence: prepare preview → record old hashes and plan hash → revalidate ownership/real paths → create verified recovery copies → durable prepared journal → stage same-filesystem replacements → apply → record committed state. A changed base returns `409 conflict`, keeping the draft. Restore creates a new revision; it does not erase history. Idempotency keys prevent duplicate applications.

Filesystem changes across several files and private records are not a single atomic transaction. Recovery compares journal stage and before/after hashes; finish only if consistent, otherwise restore verified old bytes or quarantine and block further writes on that root. Test crashes at every boundary, disk full, lock contention and external edits. When platform-specific durability or race-resistant path handling cannot be established, label the limitation and keep affected writes disabled. Do not claim immunity to a malicious same-user OS process; lockfiles alone cannot provide that boundary.

Backup freezes the writer briefly and exports a manifest of records/blobs with checksums and schema version. Verify restore to a temporary private directory before an upgrade or destructive cleanup. Retention proposal: no automatic expiry for canonical source versions, suites, decisions or curated lessons; raw run logs and non-promoted artifacts default to 30 days with visible expiry and explicit pinning. Accepted comparisons/promotions pin their required baseline, candidate, check and audit evidence as one retention set until the owner deletes it. Expired/deleted evidence is visibly unavailable and cannot support a new promotion or fresh verifiability claim; aggregate scores alone are insufficient. E0 must finalize these defaults. Deleting a run previews referenced retention sets and removes associated raw text copies and event payloads unless another explicitly retained record owns them; retained tombstones contain IDs/timestamps only. Sensitive output is not persisted when scanning fails; held records remain inaccessible until reviewed.

## 5. Versioned API contract

Publish OpenAPI and shared runtime schemas; JSON Schema validation applies on all external input despite TypeScript types. IDs are server-issued; clients do not submit absolute filesystem paths except the standalone-only repository-registration flow. All resource endpoints are repository-scoped in authorization even if the route uses a global opaque ID.

| Resource/action | Proposed route / semantics |
|---|---|
| Health/capabilities | `GET /api/v1/health` minimal status; authenticated `GET /api/v1/capabilities` |
| Registration/scan | Owner-only `POST /api/v1/repositories`; `POST /repositories/{id}/scans`; `GET /repositories/{id}/resources` paginated |
| Detail/versions | `GET /resources/{id}`; `GET /resources/{id}/versions` |
| Unified changes | `POST /resources/{id}/change-previews`; `POST /change-previews/{id}/applications` with plan hash, base revision and idempotency key |
| Associations | `GET /agents/{id}/skill-associations`; edits travel through unified change previews |
| Suites/tasks | `GET/POST /evaluation-suites`; `GET/POST /test-cases`; edits create versions |
| Execution | `POST /evaluation-runs` returns `202` and status location; `GET /evaluation-runs/{id}`; `POST /evaluation-runs/{id}/cancellations` |
| Ordered events | Authenticated `GET /evaluation-runs/{id}/events?after={sequence}` via fetch stream or bounded polling |
| Review | `POST /evaluation-runs/{id}/audits`; `/feedback`; `/improvement-proposals`; `POST /improvement-proposals/{id}/promotions` |

Routes after the first row inherit `/api/v1`. Freeze exact schemas at E0; this table is a proposed contract, not existing endpoints. Error body: stable code, safe localized message key, request ID, retryability and safe conflict details. Use meaningful `400/401/403/404/409/413/422/429/503` responses. Never return stack traces, tokens or arbitrary path contents. Reads containing resource/run/version text are authenticated too.

Cancellation is idempotent; a cancellation request and confirmed process exit are separate events. The server journals dispatch intent before starting an attempt. After restart an uncertain attempt is `interrupted` and never automatically re-dispatched; a deliberate new attempt gets a new ID. Budget reservations include both author and auditor. Runtime-reported usage may be unavailable; display unknown rather than fabricated cost. Stream reconnection uses sequence IDs and resync when retention creates a gap.

## 6. Local browser and execution security

- Bind loopback only; validate `Host`, request origin, content type, body limits and capabilities. State-changing browser requests require an exact enrolled `Origin`; reject absent, `null`, malformed and unregistered values, including ordinary cross-site form requests. No no-Origin bearer-token fallback on browser endpoints. Launcher-only operations use in-process state or separately reviewed non-browser IPC, not an open HTTP bypass. Reject DNS rebinding, wildcard origins and remote/LAN startup. There is no generic shell, URL proxy or arbitrary-file endpoint.
- Enrollment creates short-lived repository/action-scoped browser capabilities in memory. The launcher fixes the exact standalone owner-page Origin in server configuration before bootstrap; it is authorized for the bootstrap endpoint and is distinct from subsequently enrolled host origins. Bootstrap accepts only that exact Origin plus the one-time launcher code and nonce, bound to intended repositories/actions and expiry, consumed once with bounded attempts and redacted logs. This is not a general exception to origin validation. Never put bearer tokens in URLs or persistent browser storage. E0 freezes token/code expiry and attempt limits. Enrollment expires and can be revoked; revocation closes subscriptions and invalidates outstanding capabilities, restart invalidates browser sessions, and an origin/port change requires explicit re-pairing. An enrolled host cannot self-grant registration, source edits or execution.
- Keep framing disabled on standalone/control pages; permit exact registered local host origins only on `/embed`. React cross-origin access needs separately paired exact CORS origins. No wildcard credentials or automatic trust of every localhost port.
- Escape Markdown and artifacts; no raw executable HTML or remote images/fonts. Dependency and script-bearing resource content remains untrusted. Never include credentials or unrelated local files in generated fixtures.
- A browser token and typed confirmation do not authenticate a human against malicious same-user local code. Preserve existing terminal/handoff restrictions until a reviewed replacement establishes the intended boundary. Enrollment, grant expansion, run authorization and promotion authorization require a distinct owner capability on an unframeable control page or eligible terminal, never an embed token/message. Registered embed hosts are trusted only for their explicit ordinary-edit scope. Disallow evaluators from reading private state, reaching the control API or modifying canonical sources.
- For every process executing untrusted candidate/imported artifacts—including objective checkers, test/build tools and audit helpers—require an actual OS-enforced sandbox, filtered disposable fixture without `.git`/hooks/client configs/secrets, trusted toolchain image, network deny by default, bounded resources and tested whole-process-tree cancellation. E4 checks are static inspection/trusted fixture-state simulation only; no importing, compiling or running untrusted code until E5. Arbitrary submitted scripts are not approved check runners. Escape probes must include a malicious artifact executed indirectly by an otherwise trusted checker.

The host-side provider adapter must separate credentialed provider transport from untrusted tools: evaluator processes never receive the host home directory, inherited provider credentials, browser capabilities or unrestricted network simply to authenticate a CLI. E5 must prove an adapter-specific broker/isolation design; unsupported CLIs remain manual/tool-free. Do not claim a temporary directory or Node permission flag solves malicious code isolation. The [Node permission documentation](https://nodejs.org/api/permissions.html), checked 2026-10-25, is a reference for runtime restrictions, not proof of an evaluator sandbox.

## 7. Backend milestones

| Phase | Scope | Exit evidence |
|---|---|---|
| B0 / E0 | ADRs, storage/retention, transport/bootstrap contract, threat model, dependency list | Owner decisions recorded, known contradictions mapped, fixture schemas valid |
| B1 / E1 | Minimal loopback static/embed server and synthetic read API | Node-only launch, allowed/denied origins/hosts, two consumer integrations, no engine/file writes |
| B2 / E2 | Explicit root registry, bounded scanning, parser/provenance adapters | Two roots/same names, malformed and truncated scans, secret/path/reparse denial fixtures |
| B3 / E3 | Journaled versions, previews, bindings and recovery | External edit conflict, crash matrix, exact rollback, generated-copy ownership and restart tests |
| B4 / E4 | Durable suite/task/run/review records, deterministic runner/manual import | Idempotency, interrupted dispatch, event replay, cancel, invalid artifact and cross-root denial |
| B5 / E5 | One independently verified provider; then optional real tool-run sandbox | Current provider terms/capabilities, synthetic run budget, process-tree stop; Windows escape probes before tool unlock |
| B6 / E6 | Independent audit, controlled proposals/promotion | Held-out comparison, stale proposal refusal, failed checks/rejected feedback block promotion, restore |
| B7 / E7 | Packaging, optional host migration and operations | Clean local install recipe, backup/restore, legacy parity, one-listener cutover and rollback |

## 8. Infrastructure and operations plan

| Stage | Work | Evidence |
|---|---|---|
| I0 | Review packages/licenses/scripts; pin Node/package-manager/tooling; private workspace build | Reproducible lockfile/build, runtime/OS support table; no public package publication needed |
| I1 | CI on synthetic data, strict types, lint if adopted, unit/contract/component/browser tests | No credentials/provider calls; Windows primary CI plus secondary Linux where feasible; required skipped checks stay open |
| I2 | Local launch/stop, port conflict, capability expiry, health/readiness, bounded logs | No wildcard listener, clear occupied-port message, graceful stop and interrupted-job record |
| I3 | Storage journal, versioned backup/migration/restore, retention and redacted export | Injected failure/recovery checks; private data excluded from Git and distribution |
| I4 | Optional evaluator worker isolation and broker | OS enforcement on actual Windows deployment; source/private/control/network escape probes; resource limits and kill verification |
| I5 | Integration consumer guide and upgrade compatibility | Semver for public API/package/schema; old-client mismatch rejected clearly; tested rollback recipe |

Observe counts and timings for scans, saves/conflicts, queue depth, job transitions, cancellations and errors. Logs contain IDs/error codes, not prompts, artifacts, absolute personal paths or credentials by default. Synthetic benchmarks freeze reference machine and fixture size; do not claim performance or cost savings until measured.

Cutover is optional and last: compare exported legacy formats using synthetic copies first; back up through the approved procedure without auto-reading private notes; choose port and stop the old web listener before binding its replacement; retain old app for rollback. Keep `wai` task-state formats and existing accepted behavior unless a separate migration is approved. There is no bulk repository relocation or rewrite of every host application.
