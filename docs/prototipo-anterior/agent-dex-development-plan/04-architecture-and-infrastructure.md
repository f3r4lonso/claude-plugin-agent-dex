# Agent Dex: architecture, infrastructure and local operation

Status: proposed, 2026-10-25. Target: reusable React/TypeScript UI and Node.js/TypeScript backend. Workshop AI is the first host, not the architectural parent. The imported [summary](../00%20%C2%B7%20Resumen%20y%20estado.md) instead proposes Python/no iframe; [earlier backend plan](../backend-and-infrastructure-plan.md) proposes Node/embedding. The owner's explicit Node/easy-integration direction governs this target; contradictory imported statements are not accepted ADRs. Existing Python and `wai` rules remain until a scoped implementation decision changes them.

## 1. Packages and one-listener deployment

Proposed implementation home: `applications/workshop-ai/agent-dex/`, an isolated workspace whose manifest/lockfile strategy D0 reviews before creation. No packages exist merely because they are listed here.

| Boundary | Responsibility |
|---|---|
| `packages/contracts` | Runtime-validated DTO, error, event and compatibility schemas; no React/Node filesystem imports |
| `packages/client` | Injected HTTP transport/auth, cancellation and replay; no mutable global selection/token store |
| `packages/react-ui` | Scoped components/styles/providers; peer React, no required host router/database |
| `packages/core` | Taxonomy, provenance, revisions, bindings, projections and Gym domain services |
| `packages/server` | Node HTTP/static server, private storage, source adapters and journals |
| `packages/runner` | Optional provider broker and isolated author/checker/auditor lifecycle |
| `apps/web` | Standalone owner control and dedicated embed page using public components |
| `examples/react-host`, `examples/html-host` | Packed-package React consumer and built-iframe non-React consumer |

One Node process serves the local API, standalone and embed assets on a validated loopback address. Workers add no listeners. No cloud database, Redis, container orchestrator or unattended agent is required. Node starts without Python. Optional `wai` interoperability uses validated formats or bounded fixed-argument subprocesses; no terminal input or credential reads. Never execute discovered project scripts to prepare the app.

D0 verifies a supported Node LTS and pins the tested toolchain/dependencies after license/install-script review. D1 does not alter shared legacy build configuration unless the narrow change and regression checks are recorded. Legacy and new live servers do not run simultaneously under the existing one-listener constraint; fixture hosts are built assets on the Node listener. Preserve occupied processes and show a port conflict; do not kill them implicitly.

## 2. Files, private state and recovery

Canonical definitions stay in explicitly registered roots. Proposed private default is the non-repository workspace location `.workshop-ai/agent-dex/`; outside Workshop, the owner chooses an explicit private local root outside all registered repositories. Reject known network/synchronized locations and warn that arbitrary sync software cannot be inferred reliably. Do not read or migrate existing personal notes/conversations.

Store small versioned JSON records separately, immutable content-addressed blobs, and append-only journal/event segments. One writer owns mutations; no unbounded monolithic array. A storage interface allows a future database ADR, not an implicit SQLite dependency now.

Source edits use hash-bound preview, ownership/path revalidation, recovery copies, durable prepared journal, same-filesystem staging and a committed marker. The prepared plan contains expected source revision/bytes hash **and** binding-set revision/hash, plus resulting immutable binding-set record. Binding-only edits still create a set revision and journaled current-pointer transition. Recheck both bases under the write lock; a stale source or association base returns 409. Even when content returns to the same digest, the expected set revision detects the intervening change. Native field and private projection changes share one recovery plan. Experiments pin set revision/digest; promotion revalidates both baseline sources and associations. Per-root locks plus optimistic checks detect cooperating/external edits; lockfiles do not stop malicious same-user processes. Multi-file disk changes are not atomic. Recovery compares before/after digests, completes only consistent operations or restores verified bytes; otherwise quarantine and disable writes. Test crash boundaries, disk full, external edits, interrupted replacement, concurrent binding-only plans and Windows reparse races. A platform guarantee that cannot be established remains a disabled-write gate.

Collection operations persist seen observations and capture bookmarks separately. A unique collection/resource observation stores its original server-set `seenAt`; idempotent replay cannot change that timestamp or create a second record. Neither observation nor capture invokes installation, execution or XP. These private records follow the same single-writer/replay rules as other metadata.

Backup pauses the writer and exports a schema-versioned manifest with all record/blob checksums; validate restoration before upgrade. Proposed retention: canonical versions/decisions remain until deliberate deletion; raw logs/unpinned artifacts default to 30 days, finalized at D0. Accepted comparisons pin their entire evidence set. Deletion previews dependencies, removes raw copies where no retained owner exists and leaves minimal tombstones; missing evidence cannot support promotion.

## 3. Browser trust and embedding

Validate loopback bind, exact Host/Origin, JSON/body limits and repository/action capabilities on the server. Reject absent/null Origin on browser mutations; no bearer-only browser bypass. The launcher fixes one exact owner Origin before bootstrap. Bootstrap requires that Origin, a one-time code and nonce, expiry and bounded attempts; it grants scoped in-memory capabilities. D0 freezes limits. Restart/revocation invalidates sessions and closes streams. Tokens never enter URLs, persistent browser storage or logs.

Standalone/control pages stay unframeable. Only `/embed` allows exact paired local parent origins through `frame-ancestors`; API CORS and frame allowlists are distinct. Bridge messages validate origin/source/version/nonce and cannot grant privileges or authorize runs/promotions. Read-only embedding is default. An explicitly trusted host may receive ordinary-edit scope. Enrollment, expanded grants, run/promotion decisions require separate owner capability in unframeable control or eligible terminal. Typed confirmation and localhost tokens cannot authenticate a human against malicious same-user OS code.

All resource names, metadata, Markdown, error messages, audit/model text and imported artifacts are untrusted display data. Escape them by default; Markdown rendering must not enable raw HTML, event handlers, executable URLs or remote asset/font/image loads. Packaged reviewed UI sprites are application assets, not permission to fetch URLs from resource content. Enforce safe MIME types, `X-Content-Type-Options: nosniff` and restrictive CSP on responses. HTML/SVG/JavaScript artifacts never execute inline on the privileged application origin: preview only escaped inert text or offer an attachment with server-generated filename and `application/octet-stream`. No arbitrary HTML iframe/object/embed preview. Artifact retrieval uses opaque IDs checked against repository capabilities, never requested server paths or user-controlled response headers.

MVP imports are bounded manifests and individual blobs only; no archive extraction, installer or plugin execution. Validate bytes as well as declared content type, enforce count/per-file/total/depth limits before parsing, reject unsupported encodings/formats and hold sensitive output out of normal persistence. YAML/TOML/JSON adapters are inert and enforce parser-level nesting/node/string limits before materialization; reject duplicate keys and unsupported YAML aliases/merges/custom tags instead of expanding objects or invoking constructors. Sensitive-content decisions suppress derived names/summaries/diagnostics/index/export/event/log data too, leaving only an opaque ID and generic reason code; no source fragments enter normal caches. See [ingestion](08-ingestion-and-client-compatibility.md). Proposed import limits and exact allowed types are specified in [API imports](05-api-and-events.md); D0 freezes them with adversarial fixtures. Imported active content remains inert even when accepted as evidence.

## 4. Real execution gate

Static/manual Gym is usable without model access. Tool-free providers need current terms and actual capability verification. Real tool execution, including a trusted checker that compiles/imports generated artifacts, requires an OS-enforced sandbox on the deployed Windows environment. Deny live sources, private state, client config, host-control API and unauthorized network; use filtered disposable fixtures and trusted check/toolchain provenance. Separate credentialed provider transport from untrusted tools. Prove child-tree timeout/cancellation and indirect checker escape probes. A temp directory, prompt, plan mode or Node permission flag is insufficient. Unsupported adapters remain disabled; never fall back to unrestricted execution.

## 5. Delivery and infrastructure gates

| Phase | Backend/infrastructure result and evidence |
|---|---|
| D0 | Concrete ADRs, schemas, scoped runtime-rule changes, threat model, dependencies and retention/bootstrap limits |
| D1 | Synthetic two-host integration, Node-only start, auth/origin/frame/lifecycle tests |
| D2 | Bounded all-species catalogue/projections; source/path/parse fixtures |
| D3 | Agent/skill edit and binding journal; conflict/crash/restore evidence |
| D4 | Durable static/manual Gym, interrupted-state recovery, event replay and idempotency |
| D5 | Verified text provider, then Windows sandbox/checker/credential/process probes before tools |
| D6 | Independent audit, baseline-relative/inconclusive comparison, human promotion and rollback |
| D7 | Actual Workshop adoption, local packaging, backup/upgrade/restore and one-listener cutover |

CI uses synthetic fixtures, strict types and meaningful contract/component/browser/security checks without provider credentials. Record Windows primary and secondary OS evidence separately; skipped required tests stay open. Logs contain IDs/codes/timings, not content or personal paths. Public API/package/schema versions are explicit. D7 cutover retains the old launch and compatible `wai` formats for rollback; it does not relocate repositories or imply earlier increments were accepted.
