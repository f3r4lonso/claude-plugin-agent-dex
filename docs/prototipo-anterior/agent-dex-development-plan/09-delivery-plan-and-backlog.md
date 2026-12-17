# 09 — Delivery plan and implementation backlog

Status: proposed, 2026-10-25. No implementation starts merely by reading this plan. Requirements: [01](01-product-requirements.md); acceptance cases: [11](11-test-and-acceptance-plan.md).

## Delivery sequence and gates

| Slice | Deliverable | Depends on | Exit evidence / assigned roles |
|---|---|---|---|
| D0 | Resolve source conflicts; record ADRs, package/API/security/taxonomy contracts, versions and dependency decisions; narrow module-rule amendment | Current planning baseline | D1-relevant decisions ready; no repeat approval of already specified stack. Backend architect, UI designer, environment auditor, security reviewer |
| D1 | Recognizable synthetic Workshop/Cliente cards, detail, matrix sample and collection toggle in standalone, packed React host and HTML iframe | D0 | T01–T08, T26–T28 applicable to fixtures; no real discovery/provider/write capabilities. Frontend developer, UI designer, backend architect, accessibility expert |
| D1a | Owner-supplied character art: intake, slicing, background removal, normalisation, review and UI integration ([17](17-character-art-assets.md)) | D1; owner rights confirmation | B19–B21; ≥ 8 owner-approved sprites per species; no generated characters. May run in parallel with D2; the UI keeps the procedural fallback until it passes. UI designer, frontend developer |
| D2 | Explicit-root read-only catalogue across eight displayed species, provenance, bounded scanning, compatibility and private collection settings | D1 | T05–T11, T24, T31; fixture-proven adapters, unknown states and honest coverage; other than agents/skills may be curated metadata. Backend/frontend developers, environment auditor |
| D3 | Agent/skill instructions, metadata, bindings, diff/save/versions/restore/conflict/restart | D2 | T12–T16, T26–T28; crash/containment and parser parity; no editing executable infrastructure. Backend/frontend developers, security reviewer |
| D4 | Versioned tasks, durable static/manual Gym, artifacts/checks, independent review records, human feedback | D3 | T17–T21, T24–T25; imports/simulation labelled; no untrusted artifact execution. Backend architect, frontend developer, UI/UX tester |
| D5 | One verified eligible provider; tool-free text first, executable work only after actual Windows isolation/broker proof | D4 and provider authorization/evidence | T18–T20,T29–T30; no silent weaker fallback or spend escalation. Backend architect, security reviewer, debugger for actual failures |
| D6 | Controlled candidate experiments, baseline-relative promotion, rollback, approved lessons and transparent XP | D4; D5 for live claims | T21–T23; one authorized end-to-end comparison, auditor/human decisions and retained evidence. Backend/frontend developers, security reviewer, UI/UX tester |
| D7 | Actual Workshop section, documented other-host integration, packaging, migration/restore and owner first-use | D1–D6 according to adopted features | T01–T04,T24,T27–T28,T32; accepted existing behavior preserved; no blanket Python rewrite. Frontend developer, UI/UX tester, accessibility/security reviewers |

D1 is an architectural gate before feature breadth. D2/D3 form the resource-manager MVP; D4 adds useful evaluation management without waiting for safe live tools. D5 may remain unavailable on a machine without supported isolation/provider permissions; product reports that limitation. Completion of D1 alone is not completion of Agent Dex.

## Concrete backlog

| ID | Slice | Work package / ownership boundary | Validation |
|---|---|---|---|
| B01 | D0 | Contracts: kind/facet, identity, compatibility classification, states and message schemas | Golden JSON fixtures and policy truth table |
| B02 | D0 | App/module rules and dependency/runtime decision record | Exact proposed diff, source conflict dispositions, no runtime weakening |
| B03 | D1 | Contracts/client transport and read-only synthetic Node API | Runtime schema validation, auth scope, API error cases |
| B04 | D1 | `packages/react-ui`: public AgentDex, scoped tokens, cards/detail/filters | Two independent instances; no host router/global-store assumptions |
| B05 | D1 | Standalone/embed pages, bridge/bootstrap and two consumer builds | Packed artifact, real iframe, Host/Origin/nonce/revocation and lifecycle negatives |
| B06 | D2 | Registry/scanner/parser/provenance adapters | Same-name roots, malformed/partial scans and denied paths |
| B07 | D2 | Private snapshots/collection settings and client projections | Restart, lineage, read-only adapter status, four-client truth table |
| B08 | D3 | Unified edit/skill-binding draft and preview | Exact source/context closure and affected-file diff |
| B09 | D3 | Journaled apply/version/restore service | External conflict, crash injection, disk-full handling, exact recovery |
| B10 | D4 | Case/suite/fixture and durable experiment/attempt state | Idempotency, interrupted state, replay and static-only checks |
| B11 | D4 | Audit/feedback records and artifact views | Missing evidence, hard failures and cross-root denial |
| B12 | D5 | One provider adapter/current capability test profile | Owner budget/authorization, actual tools-off/cancel evidence |
| B13 | D5 | Executable artifact sandbox and credential-separated transport | Windows direct/indirect escape probes and process-tree kill |
| B14 | D6 | Candidate/holdout/comparison/promotion policy | Regression/inconclusive/stale/rejected evidence cannot promote |
| B15 | D6 | Practice ledger, dedup/reversals and optional sprite accents | No retry/revision farming; no authority or quality inheritance |
| B16 | D7 | Workshop consumer adapter and navigation | Host regression, no duplicated catalogue or forced source copy |
| B17 | D7 | Backup/restore, retention, export and upgrade guide | Checksums, evidence retention sets, redacted portable export |
| B18 | All | Accessible responsive UI and meaningful errors | Manual keyboard/screen-reader/reflow checks plus automation |
| B19 | D1a | Sprite intake record, slicing, key removal, text removal, normalisation, de-duplication, manifest | Reproducible output; no key-colour fringe; no caption pixels; ≥ 8 candidates per species |
| B20 | D1a | Contact-sheet review and owner approval | Per-sprite owner decision recorded; ≥ 8 approved per species |
| B21 | D1a | Image component, hash/function selection, silhouettes, fallback, packaging with `assetBaseUrl` | Deterministic selection test; packed consumer builds; browser tests pass; size within budget |

Each work package gets a small implementation task with exclusive files, preconditions, tests and rollback. Do not parallelize mutations to the same shared manifest/schema without a designated owner. Workers are not alone and must preserve concurrent/unrelated edits. Review interfaces before splitting frontend/backend ownership.

## Resources and skills

Reuse catalogued resources, not new agent proliferation. Relevant planning/review roles are explorer, backend architect, UI designer, game designer (bounded progression), accessibility expert, environment auditor, security/code reviewers, UI/UX tester, Homero and prompt reviewer. Frontend developer/debugger participate in future implementation as their work requires; domain trading/music roles are not invoked for unrelated expertise.

Apply engineering lifecycle and JS/TS guidance throughout; API design for contracts; React state/performance and design-system/responsive/interaction guidance for UI; WCAG for accessibility; JS testing for implementation tests; dependency/license review before package adoption. Existing installation standards govern resource sync. A planning assignment is not evidence of installed/runtime-tested client capabilities.

## Definition of done, release and rollback

For each slice: requirement/acceptance traceability, checks actually run with results, security/accessibility review proportionate to touched behavior, owner-visible limitations, reproducible integration instructions and no unresolved blocker within that slice. Skipped required platform/manual checks remain open; do not hide them in a passing total.

Use synthetic fixtures in CI without credentials or provider calls. Live checks are explicit owner-started local experiments with budgets, never mandatory secret-bearing PR jobs. No publication, commit, push, folder relocation or user-wide installation is implied by this plan.

Before a data-changing release, verify backup/restore and migrate a copy; preserve the previous launcher/compatible app version. Rollback disables only the new module or restores this task's reviewed config changes, never resets unrelated user work. D7 cutover coordinates the single approved listener and never terminates a running app without existing authorization.

Estimate effort after D1 packaging and D3 Windows write proof; sandbox feasibility may materially change D5 cost. No fixed completion date is justified by static mockups. The next bounded task is [D0/D1](12-implementation-task-brief.md).
