# 16 — D1 implementation record

Status: built and verified locally, 2026-10-25. Code: `applications/workshop-ai/agent-dex/` (isolated npm workspace, untracked, nothing committed or pushed). Task: [12](12-implementation-task-brief.md); decisions: [14](14-d0-decision-package.md); contracts: [15](15-d0-contracts.md). Integration steps: `agent-dex/docs/integration-guide.md`. **D1 is not full-product acceptance and has no independent review yet.**

## What now works

Run `INICIAR.cmd` in `agent-dex/` (after `npm ci --ignore-scripts` and `npm run build`): one Node listener on `127.0.0.1:8771`, no Python. It prints a one-time owner code and embed code. It serves the owner page, `/embed`, a React host built from the **packed** package and a plain-HTML iframe host. All data is synthetic: 16 resources (two per species, eight species over seven kinds), plus four hostile-text resources in a second repository. Characters are the owner's supplied sprites ([17](17-character-art-assets.md) §10): 68 PNG chosen per species, silhouettes for unopened resources, procedural sprite only as fallback. Seen/capture is an in-memory demonstration. The Gym tab says it is unavailable.

## Checks actually run (clean `npm ci`, then all green)

| Check | Result |
|---|---|
| Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `erasableSyntaxOnly`) | 0 errors |
| Unit and server tests (Vitest) | 77 passed after UI/UX review waves 1 to 3 (see [18](18-ui-ux-review-findings.md)): contracts 19, server 38, react-ui 20 |
| Browser tests (Playwright, installed Google Chrome, empty profile) | 33 passed, run twice with no flake (+4 skipped screenshot helpers): the earlier tests plus 9 wave-1 tests and 10 wave-2 tests (tab sentences, hidden Gym, legend, persistence across reload, tags, disabled types and clear filters, state filter and grouping, readable list, collapsed filters on a phone, left filter column, pixel font loaded) |
| Packed-artifact proof (`scripts/prove-package.mjs`) | tarball of 4 files installed into a temp project outside the workspace as a real folder (not a link); consumer typechecks with `skipLibCheck=false` and builds; bundle references no workspace source |
| `npm audit` | 0 vulnerabilities (190-package tree, direct and transitive) |
| Native Node launch | starts with `node packages/server/src/cli.ts`, PATH reduced to Node only; second launch on the same port exits 1 with a message and leaves the first running |

## Evidence by requirement

| ID | Evidence | Scope and limits |
|---|---|---|
| T01–T02 | React host installed from the tarball; two instances with independent selection, search and unique DOM ids; hostile host CSS (`h1`, `button`, `*`) does not change the component and the component does not change the host; 20 mount/unmount clicks give exactly 20 new catalogue loads and no console errors | Chrome only; no memory or listener profiling beyond request counts |
| T03–T04 | Cross-origin iframe (`localhost` host page, `127.0.0.1` frame, same port); exact origin, source, protocol, instance and nonce checks; forged and malformed messages dropped and counted; navigation, theme, selection and resize work; owner page and `/embed` from an unenrolled origin are refused; embed token expiry (15 min, clock advanced) and revocation return to pairing; server tests cover Host, Origin, null Origin, CORS, bootstrap limits, session expiry, rate limit | Time-based limits tested with an injected clock, not by waiting |
| T05–T08 (fixtures) | Classification truth table (every row); one resource per species; subagent is a facet, never duplicated; `all`, `workshop`, `client`, `unclassified` views partition the set; `clientId` alone never hides unknown mappings | Real discovery, persistence and activation unverified (out of D1) |
| T26 | Hostile names, summaries and bodies (script, SVG, `javascript:`/`data:` links, bidi, 10 000 characters, remote image) render as text: no new element, no dialog, no request outside the origin; embed sessions cannot see or name the hostile repository (403/404 identical for missing and denied); no write, execute, file, proxy or install routes; static server rejects traversal, drive, stream, NUL and encoded forms | Symlink containment **not proven**: this Windows account cannot create symlinks (`EPERM`), so that test returns early |
| T27–T28 (automated part) | 320 px viewport with 200% root text: no page-level horizontal scroll; wide tables scroll in labelled regions; every button has an accessible name; focus ring present after keyboard navigation; all controls at least 24×24 px; sprites hidden from assistive technology; forced-colours and reduced-motion smoke test; contrast measured: every species/state fill reaches 4.5:1 with ink or white text (white only on `case` 4.96 and `command` 5.61), ink on paper 14.94, secondary text on paper 5.92 | **Open (manual):** screen-reader pass, full keyboard walkthrough, 400% browser zoom, text-spacing and user-font overrides, focus-ring contrast, Firefox/Edge/Safari |

## Findings fixed during D1

| Finding | Fix |
|---|---|
| 60 requests/min limit tripped by ordinary UI use (one catalogue load is 7 requests) | Limit raised to 300/min; [14](14-d0-decision-package.md) §6 updated |
| Server used TypeScript parameter properties, which Node's native type stripping cannot run | Rewrote without them and enabled `erasableSyntaxOnly` so it cannot recur |
| Host `h2`/`button` rules (colour, radius, letter-spacing) leaked into the component | All component selectors scoped under the root class; controls normalised |
| Grid minimum width and header/select did not shrink at 320 px with large text | `min()` track sizes, wrapping nav, shrinkable select |
| Checkbox 20 px (below the 24 px target minimum) | 24 px |
| Page CSP correctly blocked an injected `<style>` in the test | Test uses the CSS object model; no policy relaxation |

## Deviations from the D0 drafts

- `ClientProjection` carries `evidence` (`current|stale|contradictory`); `classificationReason` is required; the session response includes `kind` and `repositoryIds`; the `owner` scope exists but only gates `GET /enrollments` in D1.
- Embed pairing is the person pasting a one-time embed code inside the frame; the frame learns its parent only from a non-secret `parentOrigin` query value. Tokens are **not** bound to the parent origin; the CSP `frame-ancestors` list is what limits who can frame `/embed`.
- Dependency pins are older than the [14](14-d0-decision-package.md) §4 table (React 19.3.0, zod 4.6.6, vitest 5.0.3, Playwright 1.64.0) to satisfy the 14-day age rule; authoritative list: `agent-dex/docs/dependencies.md`.
- `examples/react-host` is intentionally **not** an npm workspace member, so it can only consume the packed artifact.
- The UI loads the whole fixture catalogue once (`view=all`) and filters locally. Server-driven filtering and paging in the UI is a D2 task; the API filters are covered by server tests.
- Component errors are recognised by shape (`TransportError`), not by class, so an external transport works.

## Open items before D1 can be called accepted

1. **Independent review** (security, code, UX/accessibility) has not run. The plan requires it; spawning reviewer agents needs your go-ahead. I only self-reviewed the server and bridge.
2. Manual accessibility evidence listed above, and a second browser.
3. Symlink/junction containment on a machine or account that can create links.
4. [11](11-test-and-acceptance-plan.md) was not opened; T-IDs follow the numbering quoted in [12](12-implementation-task-brief.md).
5. Legacy regression: none run, because no shared configuration or legacy file changed (only `AGENTS.md` was amended, as approved).

**After the independent reviews ([18](18-ui-ux-review-findings.md)):** the claim "the frame never receives owner authority" was false in real browsers (the guard used `Sec-Fetch-Dest`, which `fetch()` sends as `empty`). Wave 1 replaced it with an explicit `surface` in the pairing request and a browser test that pastes an owner code into the real frame. The directory-junction containment test now runs on this machine (junctions need no administrator rights) and passes, closing open item 3. The independent code and security reviews have run; their remaining findings are tracked in 18.
