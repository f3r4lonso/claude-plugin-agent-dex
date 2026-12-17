# 18 — UI/UX and independent review findings (D1 build)

Status: reports received 2026-10-26; **waves 1 to 3 done 2026-10-26** (see the last sections); wave 4 partly done. Nine read-only reviewers looked at 35 screenshots (desktop, tablet, mobile; every screen), the six mockups and the source: ui-designer (VD), accessibility-expert (A11Y), ui-ux-tester (FLOW), ux-researcher (UXR), frontend-developer (FE), game-designer (GAME), game-art-music-director (ART), code-reviewer (CR), security-reviewer (SEC). The reports are the reviewers' own opinions; each reviewer saw only part of the screenshots (6 to 14 of 35), so findings on unseen screens are inferred from code. Where several reviewers agree, the finding is ranked higher. The `workshop:*` agent types are not registered in this session, so each reviewer was a general agent that read and followed the role definition in `infra/agents/`.

## Verdicts

- **Code review (independent):** one blocker, CR-01 (same as SEC-01); five major findings; D1 cannot be called accepted until CR-01 is fixed or the claim is retracted.
- **Security review (independent):** no blocker beyond SEC-01 (high); design otherwise held up under a live probe; no traversal, request smuggling, XSS, token leaks or private art in the repository.
- **Visual and UX:** the screens are functional but read as a wireframe next to the mockups; most visible flaws trace to a few causes below.

## Findings grouped by cause (agreement in brackets)

### A. Defects in the build (fix without a design decision)

| # | Finding | Evidence |
|---|---|---|
| A1 | Species badge and status colours never apply: one-line CSS rules were skipped by my selector-prefix script, so every badge is beige | FE-01, VD-02, ART-07, GAME-01 (4 reviewers) |
| A2 | An owner code can be redeemed from inside the embed frame: the guard used `Sec-Fetch-Dest`, which is `empty` for `fetch()`; tests forged the header. The guide's claim "the frame never receives owner authority" is false until fixed | SEC-01, CR-01 |
| A3 | Embed frame height only grows (`scrollHeight` of a document never shrinks inside a taller frame): blank 1650 px frame, cut content, no message after expiry | FE-07, CR-03, A11Y-09, FLOW-09, VD-18/19 |
| A4 | Counters incoherent: "Vistos 2 / Total 0"; capture does not mark as seen; seen/captured survive a repository change | UXR-05, GAME-02, FLOW-01/02/22 |
| A5 | Focus: a host-driven selection steals focus; focus is lost on close, on narrow layouts and after opening a related resource; Escape does not close the detail on desktop | A11Y-01/02/03/15, CR-02 |
| A6 | Compatibility table in the detail is cut off at the right edge | VD-09, FE-08, A11Y-16, FLOW-20, GAME-17, UXR-10 |
| A7 | Pairing input overflows its card; the expiry/error path is not helpful | A11Y-10, FLOW-23, UXR-09, VD-17, GAME-20 |
| A8 | Forced-colours: pressed vs unpressed look identical; selected card outline is only about 1.9:1; (to verify: the AGENTE badge pair, measured 4.58:1 by `contrast.mjs`, reviewer estimated 3.9:1) | A11Y-04/05/06 |
| A9 | Stale detail for one render; detail not checked against `repositoryId`; tab click closes the open detail and emits spurious events; capture button announces both "Capturado" and "pressed" | CR-07/08/09, A11Y-07, FLOW-13 |
| A10 | Transport identity reloads the whole catalogue on every host re-render; `collect` silently truncates at 50 pages with no "partial" notice | CR-04/05, FE-10/24 |
| A11 | Hygiene: `zz-review-shots.spec.ts` has a personal absolute path and runs in `npm run e2e`; the Windows path filter in `prove-package.mjs` never matches; Node-launch test leaks a process on failure; oversized-body test passes vacuously; symlink test could use a junction; `dependencies.md` says "not yet installed"; `export_sprites.py` deletes shipped sprites before validating | CR-20/21/22/23, SEC-15/16 |

### B. Security hardening (smaller)

SEC-02/CR-14 lockout is global per kind (accept and document, or count per kind attempted); SEC-03 theme sanitiser is a deny-list (use an allow-list); SEC-04 `//host/path` URLs; SEC-05 forbid enrolling the service's own origin; SEC-06 add COOP/CORP/Permissions-Policy and document iframe attributes; SEC-07/CR-13 dead `nonce`; SEC-08/CR-12 unexpected errors become 400; SEC-09/CR-16 codes reprinted on any stdin data, invalid `--port`; SEC-10 validate `assetBaseUrl` in the library; SEC-13 case-insensitive path compare on Windows.

### C. Clarity for a non-developer (needs wording decisions from the owner)

| # | Finding | Evidence |
|---|---|---|
| C1 | "Workshop / Cliente / Por verificar" are internal terms; "Cliente" also names the client filter; the only explanation is one dashed line | UXR-01/06, FLOW-06/07/16 |
| C2 | Chips CC/CX/GH/GM with ✓ ~ ✗ ? have no legend on the cards | UXR-03, GAME-11, FLOW-14 |
| C3 | "Capturar" and "Vistos" are unexplained; the help is only a tooltip; state is lost on reload | UXR-04, A11Y-07, FLOW-10 |
| C4 | About 20 controls above the first card (species chips including zero counts, client chips, checkbox, modes); mobile loses more than 60% of the first screen | UXR-07/23, GAME-05, VD-13, FE-17, FLOW-04/08 |
| C5 | "Incluir por verificar" is a lone checkbox; unverified cards carry no badge; filter state persists invisibly between views; empty state offers no "quitar filtros" | UXR-06/15, FLOW-05/06, VD-12 |
| C6 | Demo notice merged into the view explanation; Gym tab looks like a working tab; no onboarding | UXR-08/11/16, FLOW-03, GAME-08, VD-11 |
| C7 | Detail shows audit jargon (Correspondencia, Evidencia, Desviado) and raw ids in "Relaciones" | UXR-10, FLOW-12 |

### D. Fidelity to the owner's mockups and art direction

| # | Finding | Evidence |
|---|---|---|
| D1 | Layout: no left sidebar ("Agrupar por", clients, estado), no panel header with counters, one small card column, empty right half | VD-04/07, FE-03/05, GAME-15 |
| D2 | No pixel typography (system monospace); no pixel chrome (thick border, card shelf, logo cube, LEDs, dotted paper) | VD-03, ART-05/06, FE-15 |
| D3 | Card anatomy: no level slot, no captured mark, name wraps unevenly, chips loud, selected state looks like a focus bug | VD-06, GAME-04/12, ART-08/12/18 |
| D4 | Portraits: figures small inside the 128 canvas; no common baseline; 96 px scaling of non-grid art; silhouette reads as a rendering bug; mixed style families | ART-01/02/03/04/10, VD-01 |
| D5 | Detail has no framed hero portrait; matrix is a plain table; Gym is an empty dashed box; header tabs ambiguous | VD-05/08/10/11, ART-11/13, UXR-02 |
| D6 | Game feel without faking data: reveal on open, capture mark, function grouping, "???" only for genuinely unidentified entries, no XP/levels until real | GAME-03/06/07/09/10 |

### E. Performance and structure

FE-13/CR-25: the library inlines all 68 sprites (index.js 1.0 MB, unminified); FE-04: `AgentDex.tsx` is 725 lines; FE-06: `@layer` vs `.root` prefix decision; FE-09/12: whole-catalogue client-side filtering and un-memoised cards; CR-06: `@testing-library/react` and `jsdom` are installed but unused, no component tests.

## Record claims the reviewers found unsupported

(1) "the frame never receives owner authority" (A2); (2) T03/T04 "wrong origin/source" branches never exercised by e2e; (3) "bundle references no workspace source" is printed, not asserted; (4) "14 browser tests" is 17 files-worth while the screenshot spec is present; (5) the nonce is decorative; (6) the theme sanitiser is described as safe tokens only; (7) contrast figures come from the palette table, not rendered pairs; (8) `locale`, `dirtyChanged`, `requestClose` documented as live but unused.

## Proposed order

1. **Wave 1, defects and security (A, B top items):** A1, A2 with a real-iframe e2e test, A3, A4, A5, A6, A7, A8, A9, A10, A11.
2. **Wave 2, clarity (C):** wording and legends, one honest explanation of seen/captured, filter collapse on small screens, unverified badge, "quitar filtros", demo ribbon, Gym tab marked "Próximamente".
3. **Wave 3, fidelity (D):** sidebar and panel header, card anatomy, portrait crop and baseline, pixel chrome; pixel font only after the owner approves a licence.
4. **Wave 4, structure and tests (E):** split `AgentDex.tsx`, lazy sprites, component tests with a fake transport, visual snapshots at 390/820/1400 px.

Each wave ends with typecheck, unit tests, browser tests, new screenshots reviewed by eye, and an update of [16](16-d1-implementation-record.md).

## Wave 1 result (2026-10-26)

Checked with strict types, 76 unit tests, 23 Chrome tests and `npm audit` (0), after a clean build; screenshots retaken and reviewed by eye.

| Item | Result |
|---|---|
| A1 species and status colours | Fixed: all 31 skipped CSS rules are scoped; a unit test fails if any rule is not under the root class; a browser test measures the rendered text/background pair of every badge (all at least 4.5:1, so the reviewer's 3.9:1 estimate for AGENTE was wrong: measured 4.58:1) |
| A2 owner code in the frame | Fixed: pairing request carries `surface`; the server refuses a code of the other kind; failures lock only the attempted surface; browser test pastes an owner code into the real frame |
| A3 frame height | Fixed: the embed measures its content, not the document; browser test grows then shrinks the frame and checks the expired-session frame is small; host text for an expired frame is plain Spanish |
| A4 counters | Fixed: "Vistos x de N", "Capturados y de N", "Mostrando m"; capture marks seen; a new repository resets seen, captured and filters; changing view resets the species filter |
| A5 focus | Fixed: only a person's click moves focus into the detail (and on narrow screens, immediately); host-driven selection does not; closing returns to the opener (kept when opening a related resource); Escape and a visible "Cerrar ficha" work on wide screens; browser tests for all |
| A6 detail table | Fixed: one block per client with a plain state line and "Detalles técnicos" collapsed; no horizontal clipping |
| A7 pairing screen | Fixed: border-box sizing, plain hints with the 2-minute expiry and what to do |
| A8 contrast and forced colours | Fixed: selected card outlined in ink; pressed chips show a real check mark; forced-colours rules; a chip test in forced-colours mode |
| A9 / A10 | Fixed: stale detail guarded by id; detail from another repository refused; no detail fetch on the Gym tab; tab click acts only on change; the capture button keeps one name and carries state in `aria-pressed`; latest transport used without reloading; partial catalogues show a notice |
| A11 hygiene | Fixed: screenshot helper opt-in via `ADX_SHOTS_DIR`, no personal path; the packaging proof's Windows path filter and its "no workspace source" assertion; the launcher process is always killed; the 413 test asserts a real 413; junction containment test; atomic sprite export; `dependencies.md` status |
| Security B (SEC-02..11, 13) | Fixed: `//` and backslash request paths refused; unexpected errors are 500 with a logged id; COOP/CORP/Permissions-Policy added; own origin cannot be enrolled; theme sanitiser is an allow-list; `assetBaseUrl` accepted only on the page's own origin; launcher validates `--port` and reissues codes only on a real terminal Enter; case-insensitive containment check on Windows; the unused nonce was removed |

Not done in wave 1 (by design, planned later): C (clarity and wording), D (mockup fidelity, pixel font), E (bundle weight, component split, jsdom component tests), SEC-12/14/16 (accepted or documentation), the `@layer` decision, tolerant response parsing for older packed hosts (CR-17).

## Owner decisions for wave 2 and later

| # | Question | Decision (2026-10-26) |
|---|---|---|
| 2 | Tab names | **A**: keep Workshop / Cliente / Gym as in the mockups and add a plain sentence under each ("Funciona en los 4 programas", "Solo en algunos programas") |
| 3 | "Capturar" | **A**: keep the word, visible text "Guardar para revisar luego. No instala nada.", and persist seen and captured marks in the browser (private, per repository) so they survive a reload |
| 4 | Silhouettes | **A**: keep silhouettes for unopened entries on a beige tile, label "Sin abrir" (replaces "Sin ver", which clashed with "Sin verificar") |
| 5 | Gym tab | **B**: hide the Gym tab until the Gym exists (the `gym` view stays in the contract and still renders its explanation if a host asks for it) |
| 6 | Pixel font | **A**: bundle Press Start 2P (SIL OFL 1.1), vendored from `@fontsource/press-start-2p` 5.3.0, for the logo, tabs and section titles only; licence and provenance in `packages/react-ui/src/fonts/` |
| 7 | "Texto legible" | **A**: becomes a plain list mode: no sprites, larger text (at least 18 px), high contrast, species and client states written in words, no uppercase |

## Waves 2 and 3 result (2026-10-26)

Checked with strict types, 77 unit tests, 33 Chrome tests run twice with no flake, `npm audit` (0); new screenshots reviewed by eye at 1400 and 390 px.

Owner decisions applied: 2-A tab sentences ("Funciona en los 4 programas", "Solo en algunos programas"); 3-A "Capturar" explained in visible text and remembered in this browser per repository (ids only, `persistKey` prop to separate instances or switch it off); 4-A silhouettes on a beige tile labelled "Sin abrir"; 5-B Gym tab hidden (the view still renders its explanation if a host asks for it); 6-A Press Start 2P for logo, tabs and section titles; 7-A "Texto legible" is a plain list with no pictures and 18 px or larger text; 8-A sprites stay inside the package.

| Group | What changed |
|---|---|
| C1 names and explanation | Tab sentences under each tab and as the panel subtitle; "Programa de IA" instead of the second "Cliente"; "Tipo" instead of "Especie"; states in plain Spanish ("Funciona tal cual", "Funciona con ajustes", "No funciona", "Sin comprobar"); audit terms moved behind "Detalles técnicos" |
| C2 legend | A persistent legend of the four programs, the four states and what capture means; tooltips on every chip |
| C3 capture | Visible explanation, a "Capturado" mark on the card, remembered across reloads |
| C4/C5 controls | Filters live in a left column on wide screens and behind one "Filtros (n)" button on phones; types with no resources are disabled; "Estado" filter (Todos, Capturados, Abiertos, Sin abrir); "Agrupar por" Tipo or Función; "Por verificar" badge on cards and a line "Incluye N por verificar"; the empty result lists the active filters and offers "Quitar filtros" |
| C6 trust | A yellow "Modo demostración ... Solo consulta" ribbon, separate from the explanations |
| D1 layout | Left filter column, panel header with title, sentence and counters, type strip, dashed group titles, two cards per row on phones |
| D2 pixel look | Bundled pixel font, darker tab rail, logo mark, card shelf, dotted paper, thicker frame; the pixel font is dropped in "Texto legible" and on very small widths |
| D3/D4 cards and art | Cards with number, framed beige stage, bigger portraits that fill their frame (the empty margin of each 128 px canvas is cropped using the `box` stored in the sprite manifest), captured mark, `Sin abrir`/`Por verificar` tags; screen readers hear a short name plus a description instead of a long concatenation |
| D5 detail | Teal hero frame for the portrait, close button, per-program blocks, plain relationship names |
| Other | Search label equals its placeholder and mentions `/`; matrix with sticky first column |

Still open from the reviews (not done): server-driven filtering and paging for large catalogues (FE-09); lazy-loaded sprites to cut the 1.7 MB bundle (owner chose to keep them inside for now); jsdom component tests with a fake transport (CR-06); tolerant parsing of newer server responses (CR-17); moving the repository picker into the header (VD-16); matrix sprites and tinted cells (ART-16); a reveal animation and a "???" card for genuinely unidentified entries (GAME-03/10); SEC-12/14/16 accepted or documentation; tabs as a true tablist (A11Y-13).
