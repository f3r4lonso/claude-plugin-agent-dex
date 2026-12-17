# Agent Dex: development and implementation plan

Planning baseline: 2026-10-25. This folder consolidates all **eight Markdown documents and six PNG mockups** supplied in its parent directory. Originals are preserved. The missing numbered documents named in the source summary are reconstructed here as new proposals, not represented as recovered originals or previously approved ADRs.

**Product:** a local pixel-art catalogue and evaluation workspace for AI resources. **Primary constraint:** easy integration into other applications. React + TypeScript UI, Node.js + TypeScript backend, Workshop AI as the first intended host. Implementation, installation and live model execution are not part of this documentation task.

| Document | Answers |
|---|---|
| [01 Product requirements](01-product-requirements.md) | Scope, eight visible species, terminology, journeys and requirement IDs |
| [02 Domain/data model](02-domain-and-data-model.md) | Resource identities, versions, bindings, compatibility, progress and storage records |
| [03 Gym and improvement](03-gym-evaluation-and-improvement.md) | Realistic tasks, evidence, auditor, feedback, XP and promotion |
| [04 Architecture/infrastructure](04-architecture-and-infrastructure.md) | Packages, local service, security, recovery, CI and operation |
| [05 API/events](05-api-and-events.md) | Versioned requests, responses, authorization and event contracts |
| [06 UI/UX and pixel design](06-ui-ux-and-pixel-design.md) | Six-mockup mapping, screens, states, components and accessibility |
| [07 Workshop/host integration](07-workshop-and-host-integration.md) | React component, iframe, first host and legacy transition |
| [08 Ingestion/client compatibility](08-ingestion-and-client-compatibility.md) | Explicit roots, adapters, source ownership and four-client projections |
| [09 Delivery/backlog](09-delivery-plan-and-backlog.md) | Ordered slices, owners, dependencies, acceptance and definition of done |
| [10 Decisions/risks/readiness](10-decisions-risks-and-readiness.md) | Source contradictions, proposed ADRs, open gates and critical assessment |
| [11 Test/acceptance plan](11-test-and-acceptance-plan.md) | Requirement-to-test traceability and release gates |
| [12 First implementation task](12-implementation-task-brief.md) | Bounded D0/D1 task, not an instruction to execute now |
| [13 Source/review evidence](13-source-analysis-and-review-log.md) | Complete source coverage, review rounds and actual verification results |
| [14 D0 decision package](14-d0-decision-package.md) | Draft for owner approval: Workbench supersession, rule amendment, toolchain, dependencies, origins, security constants, ADR dispositions |
| [15 D0 contracts](15-d0-contracts.md) | Draft D1 contracts: taxonomy, DTOs, classification truth table, `AgentDex` props, `agent-dex.embed.v1`, fixtures |
| [16 D1 implementation record](16-d1-implementation-record.md) | What was built, checks actually run, evidence by requirement, fixed findings, deviations and open items |
| [17 Character art](17-character-art-assets.md) | Owner decision: no generated characters; the 7 supplied sheets, species mapping, asset pipeline (D1a), risks and open decisions |
| [18 UI/UX and independent review findings](18-ui-ux-review-findings.md) | Nine reviewers' findings grouped by cause, owner decisions, and what each fix wave changed |
| [Source manifest](source-manifest.json) | Exact hashes of the 14 original files, used to verify preservation |

Owner: read 01 → 10 → 09. Implementer: read all numbered documents and applicable project rules. Reviewers: 13 records dispositions and verification limits. These files are the consolidated Agent Dex planning baseline; parent files remain source material and older Workbench documents remain historical input.

Readiness is phase-specific: begin D0 contract/rule/dependency decisions, then D1 synthetic integration proof. Cataloguing/editing and the Gym have separate later gates. No UI mockup, XP total or design review proves runtime compatibility, a safe sandbox or actual improvement.
