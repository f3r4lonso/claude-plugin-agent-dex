# Agent Dex: ingestion, portability and client compatibility

Status: proposed, 2026-10-25. D2 must ingest all eight visual species, using seven resource kinds and the Subagent facet defined in [domain model](02-domain-and-data-model.md). Ingestion is reading and normalization, not installing, connecting, granting tools or executing discovered content.

## 1. Registration and source adapters

The owner registers the application's containing repository and optional explicit shared-resource roots. The browser cannot infer a server repository from its URL. Shared `infra` is a separate opt-in root, not an invisible parent crawl. Roots and private path mappings are server-owned; embeds select opaque IDs only.

| Kind / species | D2 source support | Execution boundary |
|---|---|---|
| Agent / Subagent | Canonical Workshop agent Markdown plus fixture-verified native profiles; explicit subagent facet/adapter evidence | No agent launch during scan |
| Skill | Canonical `skills/*/SKILL.md` and declared repository skill discovery roots | References/scripts inventoried, never executed |
| Hook | Reviewed fixture-defined event declarations or exported descriptors | Commands remain inert text |
| Command | Reviewed command Markdown/manifests in explicit resource roots | No shell evaluation/interpolation |
| MCP | Sanitized integration descriptors/explicit exported manifests | No server start, connection, discovery request or credential reads |
| Rule | Explicit repository instruction files and allowed policy directories | Read as data; no automatic adoption as application instructions |
| Plugin | Reviewed manifests with declared members/dependencies | No marketplace fetch, install or lifecycle script |

Do not hard-code speculative native paths as supported. D0/D2 record actual fixtures, adapter version and allowed source paths for each format. A bounded Agent Dex descriptor/import schema supplies read-only coverage for all kinds when native locations are secret-bearing or unsupported. Required descriptor: `{schemaVersion:"1",resources:[{localId,kind,facets?,name,summary,definitionRelativePath?,inlineDefinition?,members?,declaredClients?}]}`. Exactly one definition source is allowed. Paths must remain inside registered roots; member refs use declared local IDs. Declared clients are claims pending evidence, not verified compatibility.

Never inspect user-home client state, credentials, local settings or transcripts. Repository MCP/hook/plugin configuration may also contain secrets: use sanitized explicit exports instead of opening denied mixed configuration files. If sensitive text is discovered in an allowed body, do not persist or return the body. Suppress all derived names, summaries, diagnostic snippets, index/search tokens, export values and event/log fragments that originate from it; do not merely hide the main text. Return only the server-issued opaque resource ID and a fixed generic reason code requiring owner remediation. Do not quote the sensitive path, parser source line or extracted value. Apply this suppression before metadata indexing/events/persistence, and remove any previously cached derived content when a rescan flags the source. A quarantined record cannot contribute context, exports or evaluation evidence. Scanning does not make public material trusted.

## 2. Pipeline and containment

Pipeline: register/preflight → enumerate allowlisted metadata → apply deny rules/limits → sensitive-content precheck → bounded inert parse → suppress sensitive/unsafe derived data → identify ownership/lineage → resolve bounded references → classify portability → persist safe index/revision records → publish safe coverage and diagnostics. Resource bodies load on demand; scanner metadata results contain no arbitrary source text. Post-parse sensitive checks still apply because encoded/scalar forms may reveal content the precheck could not recognize.

Use inert YAML/TOML/JSON parsers only: no custom tags, constructors, executable deserializers, environment substitution, implicit include or network/filesystem resolution. Reject duplicate keys at every nesting level, including normalized-equivalent keys where the adapter normalizes them. For the MVP YAML subset reject anchors/aliases, merge keys, custom tags and cyclic structures outright rather than expanding them. Bound nesting depth, node/key/sequence counts and string/scalar lengths before constructing a full object graph; an input-byte cap alone does not stop alias-expansion or deeply nested parser attacks. Prefer streaming/preflight enforcement or parser-native limits; an adapter whose parser cannot enforce these bounds stays unsupported/read-only without materializing the hazardous input. D0 fixes parser-specific limits and adapter grammar. Adversarial fixtures include alias/merge bombs, custom-constructor tags, nested arrays/tables, huge scalars, duplicate keys, cycles and encoded sensitive values; safe failure must not echo source fragments.

Suggested D2 limits, finalized/tested at D0: depth 12, 5,000 discovered definition candidates, 1 MiB per text definition, 50 MiB total definition bytes, 10-second scan deadline and one active scan per root. Return partial coverage/truncation instead of silently claiming completeness. Asset closure has separate declared byte/file limits. Changes during enumeration produce stale/inconsistent diagnostics and require a new scan before evaluation.

Reject traversal, drive/UNC/alternate-stream paths, absolute references, symlinks, junctions/reparse points and secret/config/private-state paths at every read and write. Registered root checks precede body access. Resolve references only through explicit registered resource IDs or normalized relative paths inside the owning resource root. No network fetch, remote URL expansion, parent fallback or implicit package resolution. Detect cycles and missing refs; they block execution, not browsing.

Provenance includes source-relative path/selector, exact bytes digest, adapter/parser versions, ownership and generated-from lineage. Equal names/bytes and generated-looking comments do not establish canonical ownership. Multiple roots can each define `explorer`. Invalid front matter/TOML stays read-only with diagnostics. D3 agent/skill editing requires parser parity and lossless unknown-field/BOM/CRLF fixtures; other kinds remain read-only until separately scoped.

## 3. Portability is not runtime readiness

The structural classifier evaluates the fixed four-client reference set: Claude Code, Codex CLI, GitHub Copilot CLI and Gemini CLI. Evidence states `native`, `adaptable`, `unsupported` or `unknown`. A mapping is adaptable only when a concrete reviewed transformation/manual delivery contract preserves restrictions; merely promising a future adapter is unknown.

- **Workshop:** positive native/adaptable mappings for all four.
- **Client:** positive mappings for a proper subset, with remaining clients positively unsupported.
- **Unclassified:** missing, stale or contradictory mapping evidence prevents either conclusion.

Each mapping records format version, rule/adapter version, source/evidence reference, date and limitations. Recompute when policy or relevant format/runtime changes; preserve history. Owner claims do not upgrade evidence. Unknown/unavailable clients remain visible. The API defaults to `view=all`, including unclassified; it also exposes `classification=unclassified`. Selecting a client projects its evidence without filtering out unresolved mappings. Optional explicit support filtering is separate from the structural Workshop/Client views; see [API filter precedence](05-api-and-events.md).

Client projection independently displays generated, installed, drifted and runtime-verified/unverified/stale status. A portable resource can be uninstalled everywhere. A client-only resource can be installed but unusable under current permissions. A skill association can be supplied as text while native selective loading remains unverified. Show exact supplied context and observed invocation separately.

## 4. Capture, synchronization and safe improvement

**Seen** creates a private `SeenObservation` for a collection/resource pair with server-set `seenAt`. Repeats are idempotent and retain the original timestamp. It is independent of capture and performs no execution, installation or XP award. **Capture** creates a separate private bookmark/collection reference to the existing resource, optionally pinned. It does not clone a definition, install a plugin, execute a hook, enable an MCP server or award operational capability/XP. Removing a bookmark does not erase observation history. Missing/retired references remain visible as unavailable rather than silently replaced by a same-name item.

Editing canonical agents/skills creates reviewed versions. Generated client files are projections. Reuse the [shared installation standard](../../../../docs/manuals/shared-resource-installation.md): manifest ownership, exact-content adoption, conflict-before-write, all-client reporting and supported manual delivery. The first module can produce dry-run export/sync plans; user-wide writes are not part of discovery/editing. Existing reviewed generators only, fixed arguments, no discovered scripts. Installation and runtime verification remain distinct operations; partial sync is pending/conflict, not all-client activation.

Gym manifests pin the complete resource/skill/asset closure, immutable agent binding-set revision/digest and compatibility evidence version. A binding-only edit is a version transition even if canonical source bytes stay unchanged. Source/native association ingestion reconciles both through one reviewed plan; it never silently overwrites a private set. Previews and promotion check expected source and binding-set revisions/digests, so concurrent private association changes invalidate stale work. A changed reference invalidates a stale candidate comparison. Audit and human feedback can propose definition/binding changes; nothing promotes or installs itself. XP indicates accepted engagement and never resolves compatibility uncertainty or unlocks tools.

## 5. Required D2/D3 evidence

Fixtures cover every visual species; one agent/Subagent source never duplicates; Workshop/Client classification across all-four/subset/unknown matrices; malformed and secret-bearing descriptor imports with derived metadata/index/export/event suppression; same-name roots; scan bounds/staleness; parser alias/tag/duplicate-key/depth/count/scalar bombs rejected before materialization; denied traversal/link/reference cycles; inert commands/scripts/MCP/plugin membership; capture with no install side effect; generated-source drift; agent/skill save conflict and parser parity. Windows-denied link creation is recorded as missing containment evidence, not a passing test. No scan, installation or client verification was run while writing this plan.
