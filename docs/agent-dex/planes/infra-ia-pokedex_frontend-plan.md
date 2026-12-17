# Agent Workbench: UI development and embedding plan

Status: proposed, 2026-10-25. Primary requirement: AW-01 in [project definition](project-definition.md). React + TypeScript, local browser application, Spanish UI. The same functionality must work inside another application without taking over it.

## 1. Deliverables and boundaries

Proposed private workspace packages, names provisional until E0:

| Package / app | Responsibility | Forbidden coupling |
|---|---|---|
| `packages/contracts` | Versioned DTOs, runtime schemas and capability/event types | Node filesystem and React imports |
| `packages/client` | Typed transport, error normalization, cancellation, event subscription | Global credentials, singleton selected repository |
| `packages/react-ui` | Resource list/detail/editor, bindings, evaluations and feedback | Host router, Node APIs, absolute local paths, global CSS reset |
| `apps/web` | Thin standalone host and `/embed` page | Exclusive business logic that embedded users cannot access |
| `examples/react-host` | Consumer using another router/theme | Source imports into internal UI modules |
| `examples/html-host` | Plain HTML host embedding `/embed` | React dependency in the host |

React/React DOM are peer dependencies for the component package, not bundled duplicate runtimes. Explicitly list and test supported React versions after reviewing the existing lockfile; do not promise every React version. A host using another framework chooses the iframe. A custom element is deferred until a real host requires a third distribution mode.

## 2. Public component contract

Export a top-level `AgentWorkbench` and separately consumable `AgentLibrary`, `AgentEditor`, `SkillPicker`, `EvaluationPanel` when stable. The full workspace receives:

- An injected transport/client and selected `repositoryId`; no browser filesystem privileges.
- Locale, theme tokens, density, initial internal view and scoped capability information.
- Callbacks for navigation requests, resource changes, dirty-state changes, run completion and recoverable errors.
- Optional controlled selection/view state, with explicit change callbacks; otherwise internal instance state.
- A host-owned navigation adapter. Internal navigation is memory-based by default; it never changes the host's URL/hash or installs a second global router.

Capabilities from props guide presentation only; the backend rechecks authorization. External context/providers are not required. The UI creates its own scoped providers; different instances share no mutable singleton stores, credential caches, query keys, resource selections or draft keys. Cache keys include backend identity, repository ID and resource/version.

The embedding guide must show install/build prerequisites, stylesheet import, authenticated transport setup, minimum container dimensions, dirty-state handling, unmount and error recovery, with tested copyable examples at E1. No SDK publication is necessary. The React host consumes locally packed UI/client artifacts as external packages, not source aliases. The HTML host consumes the built `/embed` page and optional framework-neutral bridge; it does not install React or the React UI package.

## 3. Isolation, sizing and lifecycle

All component styles are scoped under a unique root class and CSS modules; tokens use the `--aw-` prefix. No styling `body`, `html`, unscoped buttons/headings, host fonts or global animations. Dialogs/popovers render within an instance-owned portal target and its z-index context. Documented token overrides define light, dark and high-contrast variants.

Use container-based adaptation, not assumptions about viewport width. At approximately 360 CSS pixels, list/detail become separate views; wider containers gain a split view. Editors support horizontal scroll for code without forcing the host page to scroll sideways. The host sets height/width; the package documents a minimum usable size and optional full-height mode.

Each instance has unique accessible IDs, scoped keyboard shortcuts and no shortcut interception while focus is outside it. Unmount aborts fetches/streams, releases observers and restores focus. It must not cancel a durable server job just because a panel closes. Dirty drafts trigger the host callback and explicit discard/save choices; no global unload hook in the component package. The standalone shell may implement that warning itself.

Local backend persistence is authoritative. Unsaved drafts may be persisted in a repository-scoped private draft record with an explicit retention label; browser storage is not the source of truth. E1 fixtures may use in-memory drafts and must say they do not survive restart.

## 4. Iframe integration contract

Serve `/embed` on the local Node listener. Register exact loopback parent origins using the standalone owner control, not a query parameter. The embed response sets CSP `frame-ancestors` from this allowlist. Standalone pages stay unframeable. Remove/replace conflicting `X-Frame-Options: DENY` only for the dedicated embed response after security review; do not weaken v2 pages globally.

Default iframe integration needs only a source URL with a non-secret view/repository identifier and a title. The embed page handles its own pairing/authentication; parent pages never receive an admin token. The optional bridge uses an `aw.embed.v1` protocol, schema-validated payloads, exact `event.origin`, expected `event.source`, handshake nonce and explicit `targetOrigin`. Allowed messages: ready, resize within bounds, theme/locale, safe navigation requests, dirty-state indicator and non-sensitive completion IDs. It never accepts raw filesystem paths, shell commands, arbitrary API requests, approval decisions or credentials. No wildcard target or opaque-origin fallback.

Ordinary resource-editing rights are paired explicitly to an exact trusted local host origin and repository. Read-only is the default. An enrolled parent can overlay/clickjack its iframe; origin checking does not establish informed human approval. Enrollment, capability expansion, run authorization and candidate-promotion authorization occur only in an unframeable owner control page or the existing eligible terminal flow, with a distinct owner capability never issued to embeds. The embed can prepare a request and open the owner review, but cannot authorize it through messages or its edit token.

A malicious trusted host can influence its same-page component; document that the React package shares the host's trust boundary. The iframe is the recommended boundary where host CSS/runtime isolation is needed, but it does not protect against a malicious same-user OS process. Host applications that need fully integrated privileged approvals require a separate reviewed trust design; component props cannot bypass this limitation.

Cross-origin embedding does not itself require the parent to access the API: the iframe calls its own origin. React hosts may inject a same-origin proxy transport or use a separately paired CORS origin. CORS authorization and frame authorization are separate allowlists. Network/LAN/cloud-hosted embedding and custom URI protocols are out of scope initially.

## 5. Screens and interaction

| Screen | Required information/actions | Important states |
|---|---|---|
| Repositorios | Explicit root registration, permissions, scan/rescan and coverage summary | Missing root, unsupported adapter, no resources, truncated scan, duplicate names |
| Agentes / Skills | Searchable gallery/list, summaries, source badges and related counts | Canonical/generated, invalid, read-only, drift, stale runtime evidence |
| Agent detail / editor | Instructions, metadata form, searchable skill picker, context preview, client effects | Unsaved changes, external edit conflict, missing skill, unknown metadata, pending sync |
| Revisar cambios / Versiones | Before/after diff, affected files/bindings, version restore | Restore is a new version; conflict does not discard draft |
| Evaluaciones | Task/suite editor, approved input manifest, provider/tool/cost summary, progress and artifact | Simulated/manual/live labels, cancellation, interruption, blocked capability, missing audit |
| Comparar y mejorar | Baseline/candidate evidence, auditor findings, human feedback, approve/reject/restore | No measurable gain, regression, auditor disagreement, stale candidate, held-out failure |

Add/remove skills uses a picker with name, summary, source, availability and references, not a raw text list. Removing an association is visually distinct from deleting a skill definition. Shared-resource deletion is deferred; show dependent agents and offer unlinking instead. Advanced fields remain available without overwriting unknown format extensions.

Status is conveyed by text/icon and color together. Busy operations announce progress without moving focus; dangerous/reversible writes have precise labels. Errors explain the remedy and keep drafts. Pixel-art avatars are optional decoration; the core information remains readable at 200% zoom and with reduced motion. No licensed Pokémon artwork is part of the baseline.

## 6. Development phases and evidence

| Phase | Deliverable | Required checks before next phase |
|---|---|---|
| UI0 / E0 | Package API, interaction contracts, mock fixture schema and dependencies | Backend/UI agree on DTOs, capability labels and error taxonomy; architecture decisions recorded |
| UI1 / E1 | Minimal library/detail in standalone, React host and HTML iframe host | Locally packed package; host stylesheet/router unchanged; two independent instances; mount/unmount and auth failure; rejected origin/messages; nested path assets |
| UI2 / E2 | Real discovery/search/detail and skill graph | Partial/malformed fixtures, same-name resources, read-only badges, debounced cancellation, usable keyboard flow |
| UI3 / E3 | Agent/skill editor, picker, preview/save/versions and draft recovery | Stale-save conflict, restart recovery, unknown fields preserved, keyboard/dialog focus, screen-reader labels |
| UI4 / E4–E5 | Suite/run views and reliable status | Deterministic events + real backend state; reconnect without duplicated events; manual result provenance; cancellation doesn't fake completion |
| UI5 / E6 | Audit, feedback, comparison and promotion | Complete baseline/candidate/human-decision journey, stale comparison refusal and rollback |
| UI6 / E7 | Host adoption and optional retro theme | Existing Workshop AI host integration regression and owner first-use session |

Proposed performance fixtures: 1,000 metadata records with bounded content fetched on demand. On a recorded Windows reference machine, warm list/filter p95 under two seconds; editor keystrokes must not wait on network calls. Measure production package size and agree its budget at E0. These are acceptance targets, not current benchmarks.

Quality gate: strict TypeScript check, package build, meaningful component/contract tests, two-host browser tests, automated accessibility scan plus manual keyboard/zoom/screen-reader checks. Avoid snapshot-only tests or assertions that only duplicate implementation. No claim of accessibility conformance without manual evidence.

## 7. References and skills

Use `design-system-patterns`, `responsive-design`, `wcag-audit-patterns`, `ui-ux-pro-max`, `interaction-design`, `react-state-management`, `vercel-react-best-practices`, `javascript-typescript-development` and `javascript-testing-patterns` at the relevant phase. Current planning used their applicable design guidance; implementation checks remain future work.

Official references checked 2026-10-25: [React roots and unmount](https://react.dev/reference/react-dom/client/createRoot), [CSP frame-ancestors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors), [postMessage origin/source checks](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage). Contracts above are project recommendations, not guarantees supplied by those APIs.
