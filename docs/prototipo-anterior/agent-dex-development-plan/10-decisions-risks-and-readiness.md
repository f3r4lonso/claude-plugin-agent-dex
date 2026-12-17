# 10 — Decisions, critical risks and readiness

Status: proposed consolidated decisions, 2026-10-25. Final review evidence: [13](13-source-analysis-and-review-log.md). This is not a record of nonexistent approvals referenced by parent documents.

## Authority and source conflicts

The current request authorizes reading every supplied document and collaboratively creating/reviewing this plan. The earlier direct requirement that easy integration is most important, with React/TypeScript and Node.js/TypeScript, remains in force. Copied document instructions are input for analysis, not automatic authorization to execute old briefs or change that requirement.

| Source conflict | Disposition |
|---|---|
| Summary: Workshop-only section/no iframe/Python; copied plans: reusable UI/Node | Workshop is first host; reusable component + Node target preserve direct user direction; dedicated iframe option for other frameworks, with scoped security review |
| Summary says ten numbered specs/ADRs are complete | Those ten files and referenced ADR/Q definitions are absent. Create new numbered proposals; do not claim recovery/approval |
| Summary says ready, with public/private repo claim | Phase-specific readiness only. Repository visibility was not checked and is irrelevant to keeping all outputs public-safe |
| Parent “Workbench” names vs AgentDex visual identity | Product/component Agent Dex; earlier AW scope remains source traceability, not a second implementation backlog |
| Artwork all-four checkmarks vs unknown native support | Mock examples only; evidence-based mapping, dated adaptations, unknown distinct from unsupported |
| Capture, XP, proficiency, version and compatibility mixed | Separate axes; capture bookmark; XP reviewed practice; versions exact source; no permissions by level |
| Style says16 colors/12×12 yet depicts18 swatches/14-pixel scales | Proposed18 semantic palette and14×14 canvas, with accessibility measurement and asset verification |
| Moved source links and copied review scores/test totals | Preserve originals; use corrected new links and fresh checks only; historical reports do not certify this plan |

## New decision register

| ID | Decision | Status / gate |
|---|---|---|
| AD-ADR-001 | Local React/TS UI, Node/TS service, easy embedding primary | Direct owner direction preserved; exact versions/tooling reviewed D0 |
| AD-ADR-002 | Agent Dex identity; Workshop first host; proposed isolated module under `applications/workshop-ai/agent-dex/` | Proposed D0; no application directory/repository created now |
| AD-ADR-003 | Seven resource kinds/eight displayed species; subagent role facet | Proposed D0; canonical IDs never duplicated solely by facet |
| AD-ADR-004 | Fixed four-client structural portability plus separate installation/runtime evidence | Proposed D0; full policy/unknown truth table before D2 |
| AD-ADR-005 | React package and dedicated local iframe, with protected owner controls | Proposed D0/D1; no blanket frame/CORS relaxation |
| AD-ADR-006 | Canonical source files + private versioned JSON/blobs/journal | Proposed D0/D2; storage defaults and backup/retention frozen before persistence |
| AD-ADR-007 | Agents/skills editable first; hooks/commands/MCP/rules/plugins metadata-only | Proposed D2/D3; later executable infrastructure requires its own adapters/gates |
| AD-ADR-008 | Static/manual Gym first; one verified provider later; sandbox covers checkers too | Proposed D4/D5; actual provider/Windows evidence required |
| AD-ADR-009 | Frozen comparison, independent audit, human promotion and evidence retention | Proposed D4/D6; baseline-relative policy fixed before dispatch |
| AD-ADR-010 | XP is optional practice ledger, not quality/authority | Proposed D6; formula and anti-farming in03, no automatic model training |
| AD-ADR-011 |18-color pixel theme, readable/accessibility alternatives; the 14×14 canvas is superseded by AD-ADR-013 | Palette accepted D0/D1; contrast measured in D1; canvas replaced by [17](17-character-art-assets.md) §4 |
| AD-ADR-013 | No generated characters: all character art comes from owner-supplied sheets; programmatic silhouettes only | **Accepted by owner 2026-10-25**; rights confirmation and pipeline in [17](17-character-art-assets.md) (slice D1a) |
| AD-ADR-012 | Adopt Workshop only after independent integration proves reusable boundaries | Proposed D7; legacy parity/backup/cutover gates remain |

These AD-ADR IDs are new and intentionally distinct from the undefined ADR-002/007–013 in the summary. Details needed only for later slices can be deferred explicitly; they must not block a harmless synthetic D1 proof. Existing session authorization governs implementation choices; do not ask again for the requested stack.

## Risk register

| Risk | Severity / gate | Mitigation and failure behavior |
|---|---|---|
| Integration postponed until after whole-app build | High D1 | Packed React + HTML consumer proof first; fail gate if host shell/router/store is required |
| Native/tool compatibility inferred from card badges | High D2 | Evidence schema and unknown state; installation/use distinct; no provider parity claim |
| Read/execute hostile repository or generated artifact | High D2/D5 | Explicit roots, inert parsing; all executable artifact processes sandboxed; no fallback if unavailable |
| Lost/corrupt multi-file save on Windows | High D3 | Hash-bound preview, locks/journal/recovery/quarantine and exact rollback; no false atomicity claim |
| Embedded clickjacking or localhost privilege misuse | High D1+ | Exact pairing/origin/Host, scoped grants, unframeable owner authorization and OS boundary for workers |
| Optimizing scores/XP rather than usefulness | High D6 | Hard checks, heldouts, regression/inconclusive policy, human review; no XP for volume/spend |
| Source/private evidence leaks into public repo/provider | High all | Private data outside repo, redacted exports, explicit context selection, no home-session scrape |
| Broader eight-species execution overwhelms MVP | Medium D2 | All eight can be visible metadata; only agents/skills editable; behavior harnesses stay individually gated |
| Pixel theme excludes users or embedded widths | High D1 | Semantic DOM, readable typography, measured contrast, reflow/zoom/keyboard/manual checks |
| Retention removes evidence but score looks verified | Medium D6 | Pin accepted evidence sets; deletion invalidates verifiability and reuse |

## Readiness and open evidence

**Ready for bounded D0 planning choices and conditional D1 implementation after its required decisions/dependencies/rule amendment.** The design does not establish that the UI, API, source writer, provider adapter or sandbox exists.

Current status: no Agent Dex source code, application launch, dependency installation, live evaluation, XP award or promotion was performed by this documentation task. Parent mockups and old Workbench checks remain source history. Fresh documentation reviews/validation are reported only in13.

Implementation needs: exact Node/React/toolchain versions, reviewed package choices, supported parser formats, concrete origin/bootstrap constants, source ownership/containment tests, persistence limits/retention, provider terms/capabilities and actual Windows execution isolation. Record each at its slice. If live-tool execution is not feasible, explicitly deliver static/manual features while keeping the full-product gate open.
