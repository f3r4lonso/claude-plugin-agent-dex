# Agent Dex: API and event contract

Status: proposed v1 contract, 2026-10-25. These endpoints are not implemented. Shared runtime schemas and OpenAPI are D0 deliverables, derived from the [domain model](02-domain-and-data-model.md). Browser/API boundaries use validated data despite TypeScript declarations.

## 1. Common wire rules

Base `/api/v1`; JSON UTF-8; opaque server-issued IDs; UTC RFC3339 times; digests `sha256:<64 lower-case hex>`. No absolute paths in portable responses. Only owner repository registration accepts a local root, through its dedicated authorized flow. Ordinary resource reads, versions, artifacts and events require repository-scoped capability too. Minimal health returns no content; detailed readiness is authenticated.

Collections return `{items, nextCursor, coverage?}` with opaque cursors, default `limit=50`, maximum 200, stable ID tie-break ordering. Invalid cursors/limits return 400. A resource query supports `repositoryId`, `kind`, `facet`, `classification`, `clientId`, `q`; `view=all|workshop|client` defaults to `all`. All includes unclassified resources explicitly; `classification=unclassified` is directly queryable. Workshop selects structural workshop classification; client selects structural client classification, not all resources usable by a client. The views never duplicate definitions.

Filter precedence: intersect authorized repository scope first, then optional repository ID, then view classification, then explicit classification/kind/facet/search filters. A conflicting view/classification pair is 400, not a silent override. `clientId` optionally selects a compatibility projection in any view and **does not exclude** unknown/unsupported mappings; this keeps positive-plus-unknown resources reachable in all/unclassified. If the caller requests an actual client-support filter, use `clientSupport=native|adaptable|unsupported|unknown` with required `clientId`, intersected after classification. `view=client` does not itself require a selected client; without one show the per-client summary. Unknown fields fail validation on commands, while adapter-owned source fields remain preserved.

Successful immutable detail includes `ETag` for its revision. Commands creating/applying changes carry an `Idempotency-Key` (8–128 printable safe characters) plus expected digests. The key is scoped to caller/repository/action; replay of the same request returns the stored outcome, while different content with that key returns 409. The journal stores replay metadata with the operation, not in a volatile cache. D0 fixes retention; after expiry clients reconcile operation status rather than blindly resubmit uncertain work.

Errors: `{error:{code,messageKey,requestId,retryable,details?}}`. Details are schema-limited conflict IDs/digests/field errors, never stack traces, credentials or arbitrary file content. Codes: 400 malformed; 401 missing/expired authorization; 403 denied scope/origin/capability; 404 unavailable/inaccessible ID; 409 stale/conflicting/idempotency mismatch; 413 size limit; 422 invalid definition/closure; 429 bounded capacity; 503 unavailable verified capability. No auto-retry of ambiguous provider starts.

## 2. Routes and authority

All routes inherit `/api/v1`. `Owner` means an unframeable control/eligible terminal capability, not an embed prop or bridge message. A read-only embed cannot mutate; ordinary edits require explicitly paired edit scope.

| Method/path | Input/result | Phase / authority |
|---|---|---|
| `GET /health`, `/capabilities`, `/species` | Minimal health; authenticated capability/taxonomy/policy versions | D1 synthetic; D2 real |
| `GET /repositories`; `POST /repositories` | Labels/scopes; explicit root registration creates ID | D2; registration Owner |
| `POST /repositories/{id}/scans` | Adapter selection, optional bounded scope → 202/status URL | D2; scan grant |
| `GET /scans/{id}` | Coverage, limits/truncation, diagnostics | D2; read |
| `GET /resources`; `GET /resources/{id}` | Metadata/projection; detail/relationships/current digest | D1 fixture; D2 read |
| `GET /resources/{id}/revisions`; `GET /resources/{id}/revisions/{revisionId}` | Paginated history; exact bytes/parsed view | D3; read |
| `GET /clients`; `GET /clients/{id}/projections` | Mapping/evidence/installation/runtime axes | D2; read |
| `GET /agents/{id}/skill-bindings` | Current set revision/digest/policy + ordered explicit links; suggestions separately labelled | D2; read |
| `POST /resources/{id}/change-previews` | Expected source revision/hash and binding-set revision/hash, new supported fields/text and binding operations | D3; edit |
| `POST /change-previews/{id}/applications` | Plan digest, both expected bases and idempotency key | D3; edit, never promotion |
| `GET/POST /collections/{id}/entries`; `DELETE /collections/{id}/entries/{entryId}` | Read/capture bookmark and optional local tags; explicit removal | D2; collection scope, never install |
| `POST /collections/{id}/seen-observations` | Resource ID + idempotency key → original/new server-set `seenAt` | D2; collection scope, no capture/XP |
| `GET/POST /gym/cases`; `POST /gym/cases/{id}/versions` | Versioned fixture/check/rubric/split metadata | D4; case-edit scope |
| `POST /gym/experiments`; `GET /gym/experiments/{id}` | Frozen resource/suite/runtime/comparison policy/budgets | D4; prepare; start Owner |
| `POST /gym/experiments/{id}/attempts` | Case/version/mode/authorization reference → 202/status | D4 fixtures/manual; D5 live Owner |
| `POST /gym/attempts/{id}/imports` | Bounded evidence manifest + uploaded blobs, never server paths | D4; import, provenance unverified |
| `GET /gym/attempts/{id}`; `POST /gym/attempts/{id}/cancellations` | Durable status; idempotent stop request | D4; read/cancel scope |
| `POST /gym/attempts/{id}/audits`; `/human-decisions` | Separate audit configuration; human verdict/evidence | D4 static/manual; D6 measured |
| `POST /gym/experiments/{id}/candidates` | Candidate revision/binding diff and rationale | D6; propose scope |
| `POST /gym/candidates/{id}/promotions` | Preview/current-source/current-binding-set/comparison/evidence/human decision digests | D6; Owner only |
| `GET /resources/{id}/progress` | XP-policy/ledger/evidence/provenance; no authority grants | D4; read |
| `GET /events?after={sequence}&repositoryId={id}` | Authenticated fetch stream or bounded poll | D4; read |

Every endpoint checks ID ownership through linked records, including blobs and nested audit/evidence references. Unsupported kinds can be browsed but receive explicit read-only errors for editing. Preview application cannot bypass promotion by rewriting a promotion record; ordinary editorial changes are labelled unproven.

## 3. Precise command and state semantics

Change preview request: `{expectedSource:{revisionId,bytesDigest}, expectedBindings?:{revisionId,digest}, replacementText?, metadataPatch?, bindingOperations[]}`. `expectedBindings` is mandatory for every agent edit, including source-only and empty-binding agents; non-agent resources cannot accept binding operations. Binding operations are tagged `add|remove|pin|follow-current` with skill IDs/digests. Do not allow text and metadata patches that overlap ambiguously. Response: `{previewId,planDigest,expiresAt,affectedResources,expectedSource,expectedBindings,resultingBindingSet?,diffs,diagnostics,requiredCapability}`. Application echoes both expected bases and rechecks every current revision/hash and ownership. A binding-only change creates a new immutable set and current pointer even if source bytes do not change. Expiry, stale source or stale binding bases return 409 preserving the draft. Restore previews earlier source and selected binding-set versions explicitly; neither is silently inferred from the other. Promotion also validates both. No hook/command/plugin/MCP execution endpoint exists.

Seen observation: request `{resourceId}` with collection scope/idempotency key; response `{resourceId,seenAt,created}`. First insertion returns 201. Replaying the same key returns its stored original outcome, including status. A different key for an already observed collection/resource returns 200/`created:false` with the same original timestamp; neither repeats the insertion. It never creates an entry in the capture collection. Capture is a separate bookmark operation, with no installation, execution or XP effect.

Attempt execution is `draft→queued→preparing→running→completed`, with failed/cancelled/timed-out/interrupted alternatives. Review state is independent. Cancellation records requested first, then confirms termination; it does not invent a completed job. Journal dispatch intent before external execution. Restart marks uncertain work interrupted without redispatch. Actual measured usage is tagged `reported`; absent usage is `unknown`. Reserve author and auditor budget together; unknown metering cannot substantiate a numeric cost claim.

### Imported evidence and safe artifact responses

Import manifests contain declared resource/revision/attempt lineage and opaque upload IDs; they cannot select server paths, fetch URLs, install packages or relabel missing execution attestations as verified. MVP accepts individual bounded text/JSON/blob uploads only, with no archive extraction or automatic document/plugin conversion. Proposed initial caps: 100 artifacts/import, 1 MiB per text artifact and 10 MiB total upload; cap JSON nesting at 32 and validate UTF-8/schema before persistence. D0 fixes final values and permitted formats. Sniff/validate actual bytes instead of trusting a supplied extension or Content-Type; reject unsupported/mismatched encodings and oversized payloads before expensive parsing. Non-text formats receive no inline preview until a reviewed bounded validator/renderer exists. Sensitive or failed-scan content is not persisted in ordinary artifacts.

Names, metadata, Markdown, errors and artifact text are escaped. Raw HTML, executable Markdown URLs and remote assets are disabled. `GET /artifacts/{opaqueArtifactId}` requires linked repository capability. It returns an allowlisted inert representation with `nosniff`, or a download with `Content-Type: application/octet-stream`, server-generated safe filename and `Content-Disposition: attachment`. HTML/SVG/script-bearing content is never served as executable same-origin HTML/SVG or loaded through iframe/object/embed; preview it only as escaped text. User input cannot control response MIME, disposition or filename. Evidence imports remain untrusted even when the owner accepts their task result.

## 4. Events and consumer recovery

Envelope: `{schemaVersion:"1",eventId,sequence,repositoryId,aggregateType,aggregateId,type,occurredAt,correlationId,data}`. `sequence` is a monotonic private-store stream position represented as a decimal string to avoid integer precision loss. Register event types and validate `data` per type. Initial types: `scan.started|completed|partial|failed`, `change.prepared|committed|quarantined`, `attempt.queued|started|cancel-requested|terminated|completed|failed|interrupted`, `audit.completed`, `feedback.recorded`, `candidate.created`, `promotion.committed`, `progress.awarded|reversed`.

Events contain safe IDs/status, not raw prompts, private reasoning, artifact bodies or tokens. Clients deduplicate positions and refresh authoritative detail. After retention gaps, return `409 event_gap` with a resync cursor; scopes filter delivery, not authority. Revocation closes streams. UI unmount aborts subscription but does not cancel a durable attempt.

## 5. Contract test matrix

Required: both host consumers parse the same fixtures; wrong schema/cursor/digest rejected; every ID/linked blob checked cross-repository; exact Origin/Host/bootstrap/revocation enforced; malicious names/Markdown/errors and imported HTML/SVG remain inert with safe MIME/nosniff/attachment headers; oversized/type-confused/nested/archive imports rejected; duplicate apply/start does not repeat; stale source **or binding-only** preview conflicts; all/default/unclassified reachability and filter precedence; unknown kinds retain read detail; observation replay preserves `seenAt` without capture/XP; capture never installs; missing evidence blocks promotion; XP never upgrades capabilities; event replay deduplicates and gaps resync; cancelled request differs from exited process; restart never silently restarts a provider. D5 additionally proves checker/worker/network/private-state isolation. This document specifies tests; none ran here.
