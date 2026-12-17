# Agent Dex: UI, UX and pixel design

Status: proposed implementation specification, 2026-10-25. **Character art is owner-supplied (owner decision 2026-10-25): see [17](17-character-art-assets.md), which replaces the procedural-sprite and 14×14-canvas statements below.** No application or usability test is claimed by this document. Easy embedding is the primary product requirement; the UI contract is defined in [host integration](07-workshop-and-host-integration.md).

## 1. Source coverage and interpretation

All six supplied mockups were visually inspected. They establish a visual direction and information hierarchy; their resource counts, compatibility marks, scores, XP and improvements are illustrative, not observed product data.

| Source | Observed design | Implementation interpretation |
|---|---|---|
| [Workshop gallery](../p1-workshop.png) | Red header; Workshop/Cliente/Gym navigation; search; grouping/client/capture filters; species cards; unknown silhouettes | Preserve catalogue navigation and grouped gallery; support list alternative, real scan coverage and explicit unknown states |
| [Client gallery](../p2-cliente.png) | Four-client selector; exclusive and partly shared resources; inactive client chips | Filter one dataset by structural portability; compatibility is independently evidenced, not inferred from artwork |
| [Entity detail](../p3-ficha.png) | Large avatar; versions/evolutions; purpose; source; tools; compatibility/install rows; recent uses | Add missing instructions/skill editor, provenance, audit evidence and distinct installation/runtime states |
| [Gym](../p4-gym.png) | Battle-like comparison; per-case strip; version metrics; proposed diff; feedback origin; promote/repeat/discard | Use as optional visualization over a semantic comparison; add independent audit, inconclusive/stale states and trusted owner review |
| [Style sheet](../p5-estilo.png) | Palette, pixel headings, eight species, procedural sprites, hard borders, offset shadows, segmented bars | Freeze corrected palette/grid, readable text and accessible control semantics before implementation |
| [Matrix](../p6-matriz.png) | Grouped table; four client columns; native/adaptable/no legend; notes; view switch | Same filters as gallery, dated evidence and a fourth unknown state; real table headers and text labels |

The source summary's unavailable documents 01–10 cannot supply unreviewed requirements. Its no-embedding/Python direction conflicts with the owner's direct React/TypeScript and Node/TypeScript request; Workshop remains a first host, not the module's architectural parent.

## 2. Catalogue model presented to the owner

There are seven persisted resource kinds: agent, skill, hook, command, MCP, rule and plugin. **Subagent is an agent-role facet**, displayed as the eighth species; it does not duplicate an agent definition. A transient subagent execution belongs to a run, not a new catalogue definition.

Keep these axes separate:

| Axis | Meaning |
|---|---|
| Workshop / Cliente / Sin clasificar | Structural portability across the fixed Claude Code, Codex, Copilot and Gemini comparison set; unknown evidence prevents classification |
| Compatibility | Nativo / Adaptable / No compatible / Sin verificar, with adapter scope, version, date and source |
| Installation | Generated, installed, absent or unknown; never implied by compatibility |
| Runtime evidence | Supplied context, observed use or unverified; never implied by installation |
| Capture | Local bookmark in the owner's catalogue; capturing never installs, executes or grants permissions |
| Practice and quality | Evaluation history and optional XP, kept distinct from measured task outcomes |

Workshop permits reviewed adaptations: the source matrix depicts adaptable resources at this level. Repository source is another filter, not a portability level. Names alone never merge records from different repositories.

## 3. Screens, states and actions

| View | Content and actions | Required states |
|---|---|---|
| Workshop / Cliente | Search; species/function/source/event filters; grouped cards/list; client selector; bookmark; open entity | Loading, empty, no match, partial scan, malformed resource, unknown compatibility |
| Matriz | Grouped resources, four labelled client columns, evidence and reasons; open detail | Unsupported, adaptable, verified scope and missing/stale evidence |
| Ficha | Resumen, Instrucciones, Skills, Compatibilidad, Versiones, Pruebas; source, tools, references and safe relative path copy | Canonical/editable, generated/read-only, invalid format, missing dependency, no Gym evidence |
| Editor | Metadata/body, searchable skill picker, exact-context preview, unified diff, save and restore | Dirty, validating, preview-ready, saving, saved, external conflict, synchronization pending |
| Gym | Frozen version/task/client/context/budget, execution timeline, artifacts, checks, independent audit and human feedback | Draft, queued, preparing, running, stopping, completed, failed, cancelled, timed-out, interrupted; review state separate |
| Comparación | Baseline/candidate case results, rubric evidence, diff, feedback, review request | Better, equal, regression, inconclusive, stale, missing evidence |

`Agregar skill` searches purpose, source and availability. `Retirar del agente` removes an association; it does not delete the shared skill. Unknown metadata survives editing. Generated copies point to their canonical source. Conflict errors preserve drafts and offer `Ver diferencias`; restore creates a new version.

`Entrenar` opens preparation, not immediate execution. Results present mandatory checks and artifacts before scores. `Revisar promoción` requests the unframeable owner review; embedded controls cannot authorize runs or promotion. Practice means versioned instruction/skill/context refinement, not model-weight training. XP cannot certify quality. Imported or simulated evidence remains labelled. Missing usage reads `Sin datos`, never zero.

## 4. Pixel style with readable interaction

Use the device-like red header, cream/white surfaces, dark ink, teal accents, square borders, shallow offset shadows and distinct original species silhouettes. Correct two source inconsistencies: the palette shows **18 swatches**, despite its 16-color title; displayed 28/42/56/70-pixel scales imply a **14×14 canvas**. Propose 14×14 with a 12×12 interior plus outline, pending asset verification. Scale sprites by integers; preserve original/licensed asset provenance.

Create semantic, instance-scoped tokens rather than hardcoded species colours in controls. Pixel fonts are optional for short headings and labels. Long content, editors, feedback and findings use readable system text. Preserve Spanish accents; do not reproduce the source's accent-stripping rule. A `Legible` mode changes typography without removing features.

Proposed source-matched palette, not approved contrast pairings:

| Token | Hex | Token | Hex | Token | Hex |
|---|---|---|---|---|---|
| Paper | `#F4F1E8` | Panel | `#FFFFFF` | Ink | `#1B1B2F` |
| Secondary text | `#5A5A72` | Case/header | `#D7263D` | Accent | `#2EC4B6` |
| Agent | `#E4572E` | Subagent | `#F28F3B` | Skill | `#3A86FF` |
| Hook | `#FFBE0B` | Command | `#8338EC` | MCP | `#1FA99C` |
| Rule | `#6A994E` | Plugin | `#FF5D8F` | Native | `#2A9D55` |
| Adaptable | `#F4A259` | Unsupported | `#B8B8C8` | Border | `#D9D4C5` |

Each actual foreground/background/focus pair must be measured. Bright species fills may need dark ink or a different semantic text/background pair. These proposed tokens preserve visual identity without treating the original white labels as accessible.

Use semantic HTML, labelled controls, real table headers and text/icon states in addition to colour. Decorative sprites have empty alternative text; entity names label cards. No canvas-only controls. Bars expose value, scale, sample count and unavailable state. Measure all contrast pairs; small white labels on bright species colours need particular review. No WCAG claim precedes manual verification.

At320 CSS-pixel container widths, show list then detail; wider containers support split view. Matrix/diff scrolling stays inside labelled regions. Test200% text zoom,400% browser zoom, text-spacing overrides, user fonts and forced colours without clipping. Focus stays visible and unobscured by headers/host overlays; no trap, dialogs restore focus and targets are adequately sized. Matrix has a caption, scoped row/column headers and per-cell client/status/reason text. A card's detail link and capture toggle are separate controls, never nested. Pairing allows paste/autofill; expiry preserves drafts without resubmitting actions. Reduced motion removes nonessential battle/XP animation; updates never steal focus or force scrolling.

Render resource names, metadata, Markdown, errors and artifacts as untrusted data. Escape text; disable raw HTML and remote image/font/asset loads. HTML/SVG imports never execute as previews on the privileged origin; follow the server MIME/download policy. The Por verificar group stays reachable through the all/unclassified projection even when resources do not qualify for Workshop or exclusive-client groups.

## 5. UI milestones and checks

| Phase | UI deliverable | Evidence |
|---|---|---|
| D0 | Freeze terminology, states, style tokens/grid and contracts | Six-image traceability and resolved source conflicts |
| D1 | Recognizable synthetic gallery/detail in two hosts | Packed React consumer, HTML iframe, two-instance/CSS/router/lifecycle checks |
| D2 | Read-only catalogue across all eight displayed species | Real provenance/coverage; unsupported adapters explicit; no resource execution |
| D3 | Agent/skill editing and associations only | Diff/save/conflict/restore/restart and keyboard evidence |
| D4 | Durable Gym static/manual workflow | Audit/feedback and incomplete-evidence states; no executable artifact checking |
| D5 | Verified provider and actual sandbox-backed tasks | Honest runtime/cancellation/cost evidence; unsupported modes blocked |
| D6 | Human-reviewed candidate promotion | Frozen comparisons, stale/inconclusive refusal and rollback |
| D7 | Actual Workshop adoption and remaining polish | Host regressions, accessibility and owner first-use observations |

D2's other six displayed species remain metadata-only; D3 edits only agents and skills. Test theme parity, narrow/wide containers, keyboard/zoom/screen-reader flows and large bounded catalogues. Performance targets require a recorded machine/fixture, not invented benchmarks. Applied planning guidance: design-system, responsive, WCAG, React state/performance and JavaScript/TypeScript skills; implementation checks remain future evidence.
