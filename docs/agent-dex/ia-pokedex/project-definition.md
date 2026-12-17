# Agent Workbench: project definition and functionality

Date: 2026-10-25. Stage: planning. Parent project: Workshop AI. This is the canonical definition for the new embeddable resource-management and evaluation module; v2 remains the implemented baseline.

## 1. Purpose and priority

Give the owner one understandable place to manage the agents and skills in an explicitly selected repository, see their relationships, safely change them, test realistic tasks, review an independent audit and improve versioned definitions with human feedback.

**Integration into other applications is priority zero.** A host must not adopt Workshop AI's navigation, database, directory layout, Python server or engine runtime to display this UI. It may use the standard local Node service or supply a compatible transport. The UI is web-based, React and TypeScript; the new backend is Node.js and TypeScript; operation is local to one computer. User-facing language is Spanish, with an English-capable message catalogue.

## 2. Where this comes from

The maintained [v2 product vision](../../../../infra/docs/workshop-ai-v2/product-vision.md) already requests agent editing, skills, a creation wizard and tasks. The [current progress record](../v2-progress.md) establishes V2 acceptance and partial V3/V5/V7 work; it does not establish embedding or agent training. Existing local owner-authored planning also requests galleries, a local API, separation of infrastructure/content/UI, personal-data separation and learning from feedback. Those intentions are consolidated here without copying personal notes or executing old reorganization tasks.

Reuse the v2 editor, diff/version behavior, discovery conventions, canonical-resource ownership and client capability records as specifications and fixtures where useful. Python code requires an explicit port or bounded compatibility adapter; it cannot be imported into browser/Node packages. Existing JavaScript components need a deliberate TypeScript migration rather than an assumption that they are already typed.

The current request defines the new web/TypeScript planning direction. It does not authorize directory relocation, retirement of the existing app, model purchases, installations, live evaluations, publication or unrelated application edits.

## 3. Functional requirements

| ID | Priority | Function | Acceptance evidence |
|---|---|---|---|
| AW-01 | P0 | Embed the resource manager as a React component and as a local iframe for other frameworks | Two independent hosts, same behavior and fixtures; isolation and lifecycle checks in frontend plan |
| AW-02 | P0 | Register a repository and discover its local agent/skill definitions | Explicit root and adapters; bounded scan; canonical/generated/unsupported/conflict/invalid labels; no home-directory crawl |
| AW-03 | P0 | Browse/search agents and skills, inspect purpose, source, version, relationships and compatibility | Search/filter/detail flow with empty, partial, malformed and unavailable states |
| AW-04 | P0 | Edit instructions and supported metadata; preview, save and restore a prior version | Unknown fields preserved; server validation; stale saves refused; crash recovery and undo evidence |
| AW-05 | P0 | Add/remove a skill association in an agent form | Searchable picker, explicit-vs-inferred links, dependency warnings, effective-context preview, diff before save |
| AW-06 | P0 | Persist bindings, drafts, versions and audit events | Restart recovery; isolated repositories; export/restore test; no state stored in a public resource repo |
| AW-07 | P0 | Clearly show what is actually active | Distinguish definition, assignment, availability, supplied context, observed runtime use and unverified native loading |
| AW-08 | P1 | Create agents/skills from reviewed templates | Validated preview of canonical and generated changes; ownership/conflict checks before application |
| AW-09 | P1 | Build suites of realistic, bounded evaluation tasks | Versioned fixture snapshot, expected artifact/checks, rubric, runtime profile and budgets |
| AW-10 | P1 | Follow an evaluation's progress and outcome | Queued/running/cancelled/interrupted/failed/completed states, evidence, final artifact and failure reason survive restart |
| AW-11 | P1 | Obtain an independent task audit and human feedback | Separate auditor configuration, evidence-linked dimensions, human accept/reject/edit with reasons |
| AW-12 | P1 | Propose and compare improvements | Baseline/candidate versions, blind comparison where possible, holdout checks and explicit human promotion |
| AW-13 | P1 | Export/import portable definitions, suites and reviewed results | Versioned schemas, redacted export preview, unknown versions refused; no credentials/transcripts copied |
| AW-14 | P2 | View live activity in other supported client sessions | Only approved, documented event adapters; no private session-directory scraping; stale/unknown explicitly shown |
| AW-15 | P2 | Optional retro/pixel gallery style | Original/licensed icons, readable text and reduced motion; no Pokémon assets required |

P0 is the integration/resource-management MVP. P1 completes the requested evaluation and improvement product in staged releases; it is not silently dropped from scope. P2 may follow after the owner uses the core flows.

## 4. Concepts and source of truth

- **Repository:** one explicitly registered root with permissions. A shared library is another separately registered root, not an invisible parent-directory traversal.
- **Agent definition:** instructions and metadata, independent of any running session. A runtime agent is a particular run of a frozen definition, model, skills and tool profile.
- **Skill:** instructions plus references/assets/scripts. Viewing or attaching a skill never executes its scripts or grants tools.
- **Binding:** an explicit agent-to-skill relationship, with version policy and origin. A prose mention is an inferred suggestion until confirmed.
- **Resource version:** content hash and parser/adapter version. Logical identity is repository ID + kind + relative path; renames need an explicit mapping, never a name-only merge.
- **Evaluation:** task snapshot + resolved inputs + run + checks + audit + human decision. A candidate is a separate version, not an overwrite of the baseline.

Canonical Markdown/native files remain authoritative for their content. Backend-managed JSON records store relationships that a native format cannot represent, version history, evaluations and settings. Generated client files are projections; never edit them as if canonical. Reuse the [shared installation standard](../../../../infra/docs/manuals/shared-resource-installation.md) and ownership hashes.

## 5. User journeys

1. **Find and understand:** choose repository → Agentes or Skills → filter by task/client/status → inspect instructions, source and related resources.
2. **Change safely:** Editar → add/remove skills or edit instructions → Revisar cambios and affected clients → Guardar → verify saved version and any pending synchronization.
3. **Evaluate:** choose agent version → Evaluaciones → pick realistic task/suite → review exact context, tools, provider and budget → human starts eligible run, or imports a manually produced result → inspect checks and final artifact.
4. **Improve:** read auditor evidence → add feedback → create candidate → compare baseline and candidate on development and held-out tasks → Aprobar versión or reject → preserve rollback history.

An imported result is marked externally executed/unverified. A queued synthetic event is never presented as live engine activity. Removing a binding removes Workbench-supplied context; it does not prove the client's native skill discovery is disabled.

## 6. Meaning of training

For this project, training means controlled refinement of instructions, attached skills, examples and approved lessons. It does not change model weights. An auditor can be wrong, and repeated task practice can overfit. Improvement claims must say which held-out tasks, checks, costs and limitations support them. Human promotion is mandatory; no unattended self-modifying loop.

See [evaluation and improvement](evaluation-and-improvement.md) for the executable protocol, data records and stop rules.

## 7. Recorded direction and architecture decisions

| Decision | Status | Recommendation / reason |
|---|---|---|
| D-AW-01 Local web UI, React + TS, Node.js + TS | Owner-requested direction, 2026-10-25 | New module follows this stack; existing Python runtime changes only at cutover |
| D-AW-02 Easy embedding is primary | Owner-requested direction, 2026-10-25 | Component package + language-neutral API + iframe integration proven first |
| D-AW-03 Existing project home | Proposed | Build under Workshop AI; avoid a competing catalogue/backend product |
| D-AW-04 Package boundaries and data | Proposed | Headless contracts/client, scoped React UI, Node core/server, standalone shell; local JSON with journal and hashes |
| D-AW-05 Execution and human authority | Proposed, preserves existing restrictions | Manual/import and fixtures first; live tool runs only after provider/capability and sandbox gates |
| D-AW-06 Local embedding security | Proposed replacement for v2 frame policy, module-only | Exact local host allowlists; authenticated reads/writes; no global CORS/framing relaxation |
| D-AW-07 Legacy coexistence and migration | Proposed | Keep Python app working; fixtures/mock E1 first; cut over one listener only after parity/restore checks |

Decisions D-AW-03…07 must be finalized at E0 with a recorded owner review. Drafting docs and independently reviewing them does not constitute acceptance of the implementation architecture. Existing V0–V7 acceptance history is not reset or upgraded.

## 8. Critical assessment

| Risk | Consequence | Required response |
|---|---|---|
| A beautiful standalone UI is packaged too late | Other apps cannot integrate it cheaply | E1 embedding is a release gate before editor or runner expansion |
| A binding is mistaken for runtime enforcement | False confidence in removed skills or permissions | Per-client capability status and exact context manifest; unsupported features disabled |
| Repository Markdown/scripts are trusted as execution instructions | Prompt injection, code execution or exfiltration | Parse as untrusted data; no script/hook execution during discovery; tool jobs isolated |
| Evaluation grade becomes the optimization target | Better scores without better real work | Frozen baseline, objective checks, unseen tasks, auditor disagreement and human review |
| Localhost is treated as inherently trusted | Another site or local process invokes privileged APIs | Explicit browser controls; no process-local token can authenticate a human against same-user malicious code |
| Backend rewrite consumes the whole project | New UI never ships, old features regress | Integration MVP first; bounded Node slices; preserve legacy app and defer full chat/task-board port |
| Unlimited recursive improvement | Hidden provider costs and noisy resource proliferation | Owner-started bounded experiments, one candidate at a time and no automatic promotion |

## 9. Delivery and success

E0 contracts/decisions → E1 embedding proof → E2 real read-only discovery → E3 safe editing/skill assignment → E4 persistent evaluations with deterministic/manual runners → E5 gated live execution → E6 audited improvement → E7 optional legacy adoption/cutover.

Target initial operator workflows: identify an agent and its skills in under one minute; attach/remove one skill and review the change in under two minutes. These are proposed usability thresholds, not measured results. Embedding target: a second developer integrates each documented host example without editing Workbench source or adding a host database/router. Time-to-integrate is measured during E1, with a target under 30 minutes after prerequisites.

Completion of the whole product requires P0 and P1 evidence, two-host integration, recovery/rollback, security and accessibility review, at least one authorized baseline/candidate evaluation with human decision, and owner acceptance. A documentation review or mock demo alone cannot meet that definition.
