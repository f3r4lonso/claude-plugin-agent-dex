# Agent Workbench: document review and implementation readiness

Date: 2026-10-25. Scope: relevant Workshop AI product/UI/infrastructure documents, resource catalogues and applicable rules. This is not a claim to have read every unrelated application document, personal note, vendor repository or installed skill body.

## 1. Evidence and document disposition

The existing project is **Workshop AI**, with maintained v2 specs in `infra/docs/workshop-ai-v2/` and the application in `applications/workshop-ai/`. A newer local owner-authored draft supplied additional gallery/local-API/learning intent; it remains unmodified and is not copied into public documentation. Another local archival task was inspected for relevance, not executed. No broad client-directory scan or document relocation is part of this work.

| Reviewed document or set | Findings | Disposition |
|---|---|---|
| Workspace context, index, infra/app rules and security policy | Existing map, local privacy, canonical resources, Python restrictions and approval rules | Followed; maps gain links to this plan; runtime restrictions remain until implementation changes |
| `infra/docs/workshop-ai-product-vision.md` | Continuity, agent/skill concepts, evaluation and measured outcome principles; obsolete extension-oriented passages | Preserve historical decisions and v2 scope; add new-direction pointer; reuse measurement concepts |
| `infra/docs/workshop-ai-desktop-app-discovery-brief.md` | Old discovery question already answered by approved local-web direction | Mark historical/answered, correct awaiting-approval banner |
| `infra/docs/projects/workshop-ai/README.md` | Existing project entry; stale V2 acceptance wording | Correct acceptance from progress and link new plan |
| `infra/docs/workshop-ai-v2/README.md` | Maintained entry to approved v2 | Add scoped next-module link without declaring v2 abandoned |
| v2 `product-vision.md`, §§2–6 | Editing, wizard and tasks overlap; no generic embedding or controlled improvement protocol | Keep delivered baseline; new AW requirements cover the gap |
| v2 `ux-design.md`, §§2–4 | Reusable editor/diff/picker/version flows, full-app shell | Reuse flows; avoid shell/router coupling |
| v2 `architecture.md`, §§1–8 | Python backend, canonical files, versions; DENY framing/no CORS; execution/approval safety | New module architecture proposes explicit replacements at E0/cutover; safety goals persist |
| v2 `engines.md`, §§1–3 | Evidence-based capability levels and provider gates | Recheck at integration time; no upgrades or fictional provider parity in this plan |
| v2 `roadmap.md` and active unified-app task | V5/V6 overlap with this request | Add routing note; new brief is planning-only, not an automatic trigger to continue Python increments |
| v2 `document-review.md` | 2026-10-20 historical contradiction register | Preserve historical record; link this dated review |
| Application `README.md`, `AGENTS.md` and `docs/v2-progress.md` | Existing working launch, V2 acceptance, partial V3/V5/V7; no TS embedding module | Add plan entry/progress note; no code or runtime-rule change |
| `docs/stage-2-context-store-plan.md` | Scoped knowledge, recap and benchmarking | Reuse provenance and baseline principles, defer broad compression/token-routing scope |
| Shared agent/skill catalogues and installation standard | 29 agents/33 skills in catalogues; generated adapters/ownership manifests | Reuse existing roles; no new resources installed; bindings cannot promise native enforcement |
| Historical Infrastructure UI architecture/chain references through v2 review | Older source of security and chain concepts, now historical | Reference v2 reconciliation; not a new implementation target or fresh code audit |

Older VS Code extension plans remain paused; pilot/Stage 1 and two-PC documents remain their own records. They do not authorize a new embedding/server implementation or provide evidence for it. The previous document review supplies their historical disposition; they were not independently re-audited line by line in this turn. No unrelated trading/game/media project was reviewed or changed.

## 2. Requirement reconciliation

| Latest owner request | Covered by |
|---|---|
| Local web, React/TS + Node/TS | Definition D-AW-01; frontend/backend package and process plans |
| Easy integration into other applications is most important | AW-01; E1 two-host packaged integration is first build gate |
| Find agents/skills in application's repository | AW-02/03; explicit root discovery and provenance adapters |
| Edit agents; add/remove skills easily; save data | AW-04…08; unified draft, preview, conflict-safe versioned save and persistence |
| Real-context test tasks, auditor, final result and human feedback | AW-09…12; frozen fixtures, checks, separate audit and review |
| Agents learn and improve | Controlled candidate protocol and curated lessons; no model-weight training claim |
| Find existing project and review its documents | Evidence/disposition table above and links from maintained entry points |
| UI, backend and infrastructure plans | Separate frontend and backend/infrastructure milestones with acceptance evidence |
| Work with available agents and skills in review cycles | Catalogue-based role selection and round records below |

## 3. Review method and resources

The full catalogues were considered for relevance. Domain-specific trading, music and game-production roles do not add useful independent evidence to this architecture and were not invoked merely to consume all available resources. No 100-agent Arena tournament or infinite background loop is implied by the owner's request for collaborative review.

Completed planning contributions: `explorer` (existing documents), `backend-architect` (backend/infrastructure), `ui-designer` (embedding/UI). Separate reviewers: `security-reviewer` and `code-reviewer`. `homero-prompt-engineer` drafts the bounded first implementation task; `prompt-reviewer` independently scores that task. Each contribution is read-only; the primary session consolidates files. Reviews are design evidence, not implementation test results.

Applied skills by relevant responsibility: `engineering-lifecycle`; `api-design-principles`; `javascript-typescript-development`; `design-system-patterns`; `responsive-design`; `wcag-audit-patterns`; `react-state-management`; `vercel-react-best-practices`; `ui-ux-pro-max`. ADHD skill shapes owner summaries. Testing, dependency-review and interaction skills are mapped to implementation phases, not falsely reported as executed tests. Native roles/skills reused here need no new installations or generators.

## 4. Review rounds

| Round | Evidence | Status |
|---|---|---|
| 1: independent discovery and proposals | Explorer, backend and UI agent reports reconciled against current rules/progress | Complete; embedding first, source lineage, native-skill caveat, Python transition and controlled evaluation incorporated |
| 2: adversarial review of written plan | Independent security and critical architecture reviews; implementation-brief review | Complete; findings below incorporated |
| 3: revision check | Security, architecture and prompt reviewers rechecked fixes | Complete; no unresolved documentation/first-slice planning blockers; implementation evidence remains open |

### Findings and resolution

| ID / severity | Finding | Resolution / reviewer outcome |
|---|---|---|
| SEC-01 / High | Trusted tests may execute untrusted generated/imported code | Sandbox gate covers checkers/builds/audit helpers too; E4 static-only; E5 indirect escape probes. Security re-review: resolved |
| SEC-02 / High | Embedded parent can clickjack privileged human authorization | Ordinary edits require trusted paired host; grants/run/promotion authorization uses unframeable owner control/eligible terminal with separate capability. Resolved |
| SEC-03 / Medium | Absent/null Origin behavior unspecified | Exact Origin on browser mutations; absent/null rejected, no token-only bypass. E1 negative tests. Resolved |
| SEC-04 / Medium | Bootstrap/revocation underspecified | Code/nonce/origin/actions/expiry binding, single use, bounded attempts, restart invalidation and revocation close subscriptions. Resolved |
| C1 / Medium | Packed-package requirement contradicted no-React HTML host | Packed UI/client for React; built iframe/optional neutral bridge for HTML. Architecture re-review: resolved |
| C2 / High | Promotion had no baseline-relative gain/regression rule | Frozen comparison policy, conservative pilot rule, variation/missing-evidence inconclusive verdict and no post-hoc score override. Resolved |
| C3 / Medium | Existing Python/one-listener/frame rules could block E1 | Brief requires scoped E0 amendment and one Node listener serving independent built examples, preserving legacy. Resolved as planning gate |
| C4 / Medium | Expiry could remove evidence supporting retained scores | Accepted comparisons pin their whole evidence set; missing evidence becomes unverifiable and cannot support new promotion. Resolved |
| Reference resolver / detail | Complete skill closure could include arbitrary files/URLs | Registered IDs/relative grammar, no remote fetch/UNC/parent traversal, same containment and limits as discovery. Resolved |
| PR-01 / Medium | Bootstrap Origin appeared to require prior enrollment | Fixed launcher-authorized owner Origin precedes enrolled host origins; no general origin bypass. Prompt re-review: resolved |
| PR-02 / Low | Typechecking plain HTML was ambiguous | Typecheck TS-bearing packages/bridge; HTML gets asset/build/browser checks and N/A typecheck. Resolved |

`prompt-reviewer` scored the first implementation brief 4.5/5 initially and 4.8/5 after clarification, across eight rubric dimensions. This is a prompt-quality assessment, not a product-quality, security-enforcement or model-improvement score. No independent reviewer ran application tests or live providers.

## 5. Readiness assessment

**Ready for E0 and the E1 integration-first build once the concrete architecture/dependency decisions are recorded.** No runtime prototype was built in this planning task. E1 can use synthetic data and requires no live provider, private-state migration or model-training infrastructure.

| Gate | Needed to start/finish | Current evidence |
|---|---|---|
| E0 | Record D-AW-03…07, supported versions/tooling, retention, bootstrap and scoped app-rule update | Proposed and reviewable; owner acceptance remains open |
| E1 | Package consumed externally in React host and plain HTML iframe host; lifecycle/auth/CSS/router checks | Acceptance specified; not implemented or tested |
| E2/E3 | Discovery adapter parity, file containment, safe writes/recovery and restart | Design specified; platform evidence remains open |
| E4 | Persistent deterministic/manual evaluation and audit/feedback UI | Protocol specified; implementation/evidence open |
| E5 | Current provider terms, capability verification, budgets and Windows sandbox/credential separation | Unverified; live/tool-using execution remains disabled |
| E6 | Baseline-relative promotion policy, holdout discipline, independent audit and human decision | Protocol specified; pilot and actual improvement not demonstrated |
| E7 | Optional legacy adoption, private-data backup/restore and migration parity | Deferred until module acceptance; no existing private state accessed |

The Node stack is a direct user requirement. No additional confirmation is needed to restate it. Implementation dependencies, optional architecture choices and irreversible/external actions remain governed by the concrete implementation task and existing authorization rules. This planning request does not execute that task automatically.

## 6. Verification record

Planning documentation only. Existing test counts in v2 documents are historical records; they were not re-run. This plan has no live provider-run, security sandbox, accessibility, performance or improvement results.

Executed documentation checks, 2026-10-25: seven new Markdown files decode as UTF-8, have no trailing whitespace, all 17 local links within those files resolve, and each has a workspace INDEX entry. Nineteen new integration link targets across 14 maintained entry-point documents also resolve. `git diff --check` passed separately in the infrastructure and application repositories; Git reported normal LF/CRLF conversion warnings, not whitespace errors. No generated resource, package manifest, lockfile, source code or runtime rule was changed.

The initial infrastructure working tree contained three unrelated untracked documents. They were preserved; none was rewritten, copied or added to the maintained catalogue. No commits or pushes were made. The workspace root is not a repository, so its context/index changes are verified as files separately.
