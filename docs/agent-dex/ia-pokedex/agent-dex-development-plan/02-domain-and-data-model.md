# Agent Dex: domain and data model

Status: proposed implementation contract, 2026-10-25. No data migration or runtime was executed. Reconciles the [imported summary](../00%20%C2%B7%20Resumen%20y%20estado.md) and [earlier definition](../project-definition.md); their missing numbered specifications are not evidence of an existing schema.

## 1. Taxonomy and the two views

Seven resource kinds produce eight visual species:

| Resource kind | Visual species | Definition boundary |
|---|---|---|
| `agent` | Agent; Subagent when the `subagent` role facet is present | Instructions/metadata; subagent is a role of this same resource, never a duplicate definition |
| `skill` | Skill | Procedure plus bounded references/assets; attaching it never executes scripts |
| `hook` | Hook | Event-trigger definition; discovery does not execute its action |
| `command` | Command | Reusable command/instruction definition, not an arbitrary shell-execution request |
| `mcp` | MCP | Server/tool integration descriptor; not an automatically connected server |
| `rule` | Rule | Repository/client instructions or policy definition |
| `plugin` | Plugin | Manifest and declared membership/dependencies; not installed by capture |

D2 lists all eight species. Unsupported formats remain visible, with diagnostics and read-only detail. An agent with the subagent facet has one ID and one editable source; presentation chooses its Subagent card. Union filters deduplicate IDs. Client applications are a separate registry, not a ninth resource species.

**Workshop** and **Client** classify structural portability, not filesystem ownership or installation. The reference client set is Claude Code, Codex CLI, Copilot CLI and Gemini CLI. `workshop` requires documented native/adaptable mappings for all four; `client` means a positive proper subset with the remaining mappings known unsupported; `unclassified` means insufficient or contradictory evidence. If only one client is positively known and others are unknown, show that evidence but keep classification unclassified. Classification is recomputed against a versioned compatibility policy. Workspace and project roots may each contain any classification.

## 2. Identifiers and immutable versions

All IDs below are opaque server-issued strings. Digests use `sha256:<64 lowercase hexadecimal characters>`; dates are UTC RFC3339. Browser APIs never expose private absolute paths.

| Record | Required fields |
|---|---|
| Repository | `id`, `label`, private root registration, allowed resource roots, permissions, created time |
| Resource | `id`, `repositoryId`, `kind`, `facets[]`, name/summary, `sourceId`, `currentRevisionId`, diagnostics |
| Source | relative path and optional manifest selector, format, adapter/version, `ownership`, generated lineage |
| Revision | digest ID, resource ID, parent revision, original-byte digest/blob ID, parser version, origin/time |
| Binding | agent ID, skill ID, `follow-current\|pinned`, optional pinned revision, required flag, owner/native/import provenance |
| BindingSetRevision | Opaque revision ID, agent ID, ordered normalized bindings, content digest, parent binding-set revision ID, normalization/policy version, origin/time |
| Collection entry | owner-local resource ID, optional pinned revision, tags/note, capture time; no installation effect |
| SeenObservation | Collection/resource IDs, server-set `seenAt`, operation/idempotency identity; unique collection/resource pair |
| Client projection | resource/revision/client IDs, mapping evidence, installation evidence, runtime evidence, limitations |

Resource identity survives ordinary edits. Renames require an explicit mapping; equal names or bytes alone never merge identities or grant overwrite ownership. Multiple definitions in one manifest use stable adapter selectors; D3 writes only formats with tested lossless round trips. Original bytes remain authoritative, including unknown metadata, BOM and line endings. A composite manifest is edited as one source with all affected resources in its preview.

Bindings do not invent native fields. Where unsupported, private Agent Dex records own them and exports include them explicitly. A prose reference is an inferred suggestion until confirmed. Every agent has a current immutable binding-set revision, including an empty set. Its digest covers canonical JSON of schema/policy version, agent ID and ordered normalized binding values (`skillId`, revision policy, pinned revision when required, required flag and provenance). Ordering controls supplied-context order; reject duplicate skills, inconsistent pin fields and invalid IDs rather than sorting away meaning. Parent/time/operation metadata is outside the content digest; a new revision ID distinguishes returning to the same content. Historical sets remain immutable.

A draft/preview freezes both source revision/bytes digest and binding-set revision/digest. Binding-only edits create a new binding-set revision even when source bytes are unchanged. Recheck both expected current revisions and hashes during application; a concurrent binding-only change returns 409 and preserves the draft. A native skill-field update includes the source edit and binding-set transition in the same journaled plan. Every evaluation resolves follow-current into exact resource/reference digests and freezes the binding-set revision/digest in its closure; promotion validates the current baseline source **and** binding set. Source-only hashing cannot detect a changed private association.

Seeing and capturing are independent. An idempotent seen-observation operation inserts `seenAt` once for a collection/resource pair using server time; repeats return the original observation without another award or timestamp mutation. Observing does not create a capture entry, install, execute or award XP. Capture creates its own bookmark and may be removed without erasing observation history. Private collection exports preserve seen/captured as separate fields.

## 3. Evidence, capabilities and progress

Compatibility has independent fields: mapping `native|adaptable|unsupported|unknown`; installation `not-installed|generated|installed|drifted|unknown`; observed runtime `unverified|verified|stale`. Each includes evidence IDs, adapter/runtime/platform version and verification date. Native mapping does not establish installation; installation does not establish activation.

Capability records describe actual actions (`text`, `read-task`, `edit-task`), tools, isolation and evidence. Current legacy levels remain evidence, not universal guarantees. Removing a skill binding removes Agent Dex-supplied context; it does not prove native client discovery is disabled.

XP is **engagement**, never ability, compatibility, permissions or certification. Each append-only award stores `awardId`, `resourceId`, `resourceRevisionId`, canonical task fingerprint, attempt/evidence/review IDs, policy version, award type, points/reason/time and optional reversed-award ID. Deduplicate by resource ID + canonical task fingerprint + award type across retries, models and revisions; a policy revision cannot create a second award for the same activity. Corrections append reversals. The fingerprint covers frozen objective, fixture and trusted checks; cosmetic names/attempt IDs cannot create tasks. Historical XP may remain visible after revision changes, but revision-specific evidence is separate. The proposed numeric policy, cross-revision 15-XP cap and practice-level formula are defined in [Gym and improvement](03-gym-evaluation-and-improvement.md); D0 records acceptance. Simulators and unverified imports cannot receive verified task XP, and provenance remains visible. Deleted/revoked evidence makes affected awards unverifiable and removes them from verified progress without rewriting history.

## 4. Gym and private persistence

Versioned records: `CaseVersion` (species/harness, fixture, expected artifacts, checks, rubric, split); `Experiment` (baseline/candidate closure, policy and budgets); `Attempt` (mode, execution state, configuration, usage); `CheckResult`; `Audit`; `HumanDecision`; `Candidate`; `Promotion`; and `EvidenceSet` linking required artifacts/checks/decisions.

Execution and review are separate state machines. `completed` is not `passed` or human accepted. Missing audit/evidence is unknown. Human promotion requires current revisions and frozen comparison policy; XP cannot satisfy that gate. Static-only species use suitable harnesses; unsupported harnesses cannot run.

Canonical definitions remain repository files. Private versioned JSON records, immutable blobs and a durable journal live outside public repositories. Accepted comparisons pin their full evidence set; deleting required evidence makes historical claims unverifiable and blocks reuse. Schema migrations require backup, checksummed restore evidence and an explicit version change. See [architecture](04-architecture-and-infrastructure.md) and [API](05-api-and-events.md).
