# 11 — Test strategy and acceptance matrix

Status: planned tests, 2026-10-25. None of the application/runtime checks below was executed in this documentation task. Link/coverage/review checks actually run belong in [13](13-source-analysis-and-review-log.md).

## Traceable cases

| Case | Required evidence | Slice |
|---|---|---|
| T01 | React host consumes packed public artifact, HTML host built iframe; no internal source aliases, host DB/router/store adoption | D1 |
| T02 | Two UI instances isolate IDs/selections/requests/overlays;20 mount/unmount cycles leave no duplicated listeners or stale updates | D1 |
| T03 | Exact Host/Origin, absent/null mutations, CSRF form/preflight, wrong bridge source/version/nonce, enrollment expiry/revocation/restart fail safely | D1 |
| T04 | No iframe token/message can enroll, expand grants, authorize run or promotion; owner page remains unframeable | D1/D5/D6 |
| T05 | Search/group/filter/switch gallery-list-matrix preserves one consistent ID/selection set and accessible unknown group | D1 fixtures/D2 |
| T06 | Four-client truth table: all positive mappings→Workshop; known subset→Cliente; unresolved→unclassified; exclusive only if all other clients conclusively unsupported | D2 |
| T07 | Opening marks seen; capture bookmark persists and reverses without install/execute/network/tool grant; same-name/rename identities remain distinct/stable | D2 |
| T08 | Eight visible species count consistently; subagent facet does not duplicate source; executable kinds metadata-only; compatibility ≠installed≠observed use | D2 |
| T09 | Explicit two roots with same names, nested boundaries, size/depth/time limits and partial scan coverage | D2 |
| T10 | Secrets/vendor/dependency/private paths, traversal, UNC/drive-relative, symlink/junction/reparse and reference-closure escapes denied before inclusion | D2/D3 |
| T11 | Malformed/unsupported/invalid UTF-8 files remain diagnostic/read-only; bounded errors do not crash catalogue or imply full scan | D2 |
| T12 | Unknown metadata/comments where supported, BOM and CRLF survive supported edits; unsupported round-trip formats refuse writes | D3 |
| T13 | Generated/owner-managed/unowned changes cannot overwrite canonical bytes; lineage proof and sync status are explicit | D3 |
| T14 | Agent instructions+skill add/remove use unified preview; no shared definition deleted; native-client skill denial not claimed | D3 |
| T15 | Pinned/follow-current resolve exact skill/reference closure; missing/cyclic/out-of-root dependency blocks eligible run | D3/D4 |
| T16 | Concurrent/external save returns conflict preserving draft; crash at every journal stage, disk full and lock failure recover or quarantine; restore exact bytes as new version | D3 |
| T17 | Case/task/suite/version/hash manifests freeze inputs, checks/rubric/policy/runtime/budget and split; source changes do not rewrite history | D4 |
| T18 | Duplicate/ambiguous start cannot dispatch twice; cancel request vs confirmed exit; restart yields interrupted with no automatic paid retry | D4/D5 |
| T19 | Simulated/manual/tool-free/tool-using labels persist; unverified import cannot acquire runtime attestation; D4 never executes artifacts | D4 |
| T20 | Objective fail/missing check or audit beats high score; auditor cannot change hidden checks, source, budget or approval | D4/D5 |
| T21 | Human accept/reject/correction references exact evidence; hidden holdout answers stay out of author/improver context; consumed holdout not reused for tuning claims | D4/D6 |
| T22 | Regression, insufficient variation data, stale baseline, rejection or expired evidence blocks promotion; approved rollback exact and sync status honest | D6 |
| T23 | XP dedup per resource/task fingerprint/type across retries/revisions/models; reversal and evidence loss recalculate verified progress; no authority changes | D6 |
| T24 | Private data never in public registered repo; backup manifests restore records+blobs; redacted exports; retention/deletion invalidate linked verification | D2–D7 |
| T25 | Host/manual evidence import only explicit chosen snapshots; unknown attribution remains unknown; no private session/home transcript ingestion | D4/D7 |
| T26 | Every source/blob/run/event lookup authorized against repository/action scope; no arbitrary shell/file/URL proxy/self-grant; malicious names/Markdown/errors/HTML/SVG artifacts render inertly, safe MIME/nosniff/download attachment, remote assets blocked | All |
| T27 | Keyboard and screen-reader flows in both hosts: named cards/toggles, native table headers/cells, unobscured focus, dialog return, no trap or forced scrolling | All UI |
| T28 |320 CSS-pixel reflow,200% text zoom,400% browser zoom, text spacing/user fonts/forced colours; measured AA text/UI contrast; reduced-motion parity | All UI |
| T29 | Current provider/tools-off/cancel/usage evidence and approved budget; no credential reads or silent cloud fallback | D5 |
| T30 | Actual Windows sandbox denies source/private/control API/credentials/network escapes, including generated artifact invoked by trusted checker; kills child tree | D5 |
| T31 | Capture/rescan hook/MCP/plugin/command never launches or installs; generator preview/ownership and all-client status reporting match actual managed scope | D2 onward |
| T32 | Actual Workshop first host uses public contract without duplicated resources; legacy accepted behavior, one-listener cutover and rollback pass | D7 |

## Test layers and fixtures

Use unit tests for classification, reference resolution, reducers and XP ledger; API/schema/adapter golden fixtures for boundaries; integration tests for save/recovery/auth; component and browser tests for real package consumers and user flows. Avoid implementation-mirroring assertions or snapshot-only confidence. D0 reviews exact test tooling/dependencies instead of assuming a framework is installed.

Fixtures cover two same-name roots, all eight species, generated/canonical lineage, missing/stale compatibility, reviewed adaptation and absent runtime evidence, invalid headers, mixed line endings, missing skill asset, reused task evidence and interrupted jobs. They contain no actual private content or credentials. A known secret-pattern sentinel is synthetic; real secret files are never opened for a test.

CI is provider-free and uses fake dispatch adapters. A mocked cancel proves state handling, not actual process-tree kill. A parser fixture proves that format example, not native CLI activation. Tool-free and OS-isolation claims need explicit local evidence with actual runtime versions. On Windows, inability to create a required reparse fixture is a recorded open gate, not a passing security check.

## Accessibility and usability evidence

Automated accessibility checks complement manual keyboard, screen-reader, zoom/reflow, text-spacing and high-contrast checks. Matrix uses caption and scoped row/column headers; each cell exposes client+status+reason without hover or color. Cards have separate named detail links and capture toggles, no nested interactive elements. Battle art is optional decoration over a textual case comparison. Bars expose metric/value/unit/range/sample count or `Sin datos`.

Pairing accepts paste/autofill; expiry preserves drafts without automatically resubmitting a save/run/promotion. Focus cannot be hidden by sticky headers or host overlays. Test all foreground/background badge/control/focus pairs against AA criteria, not the palette in aggregate. Image source contrast is not approved automatically. Manual observations are required before conformance claims.

Proposed operator trials: identify one agent's skills in under one minute; attach/remove a skill with review in under two minutes; another developer integrates each documented host within30 minutes after prerequisites. Record actual timings/confusion and revise design; these are targets, not existing observations. Performance budgets are agreed at D0 against a recorded Windows machine and bounded fixture; no PNG metric is a benchmark.

## Release evidence format

For each case record requirement IDs, fixture/check/version, environment, result (`pass`, `fail`, `not-run`, `not-applicable`), artifact/log reference, reviewer and limitation. A required `not-run`/unsupported test keeps its feature gate open; exclude N/A only with a reason. Typecheck TS-bearing code; plain HTML gets asset/browser validation, not fabricated TS tests.

Acceptance requires the slice's checks plus relevant regression tests and independent review. Final product acceptance additionally needs real host and authorized Gym evidence, human review and rollback. Documentation readiness never substitutes for these implementation results.
