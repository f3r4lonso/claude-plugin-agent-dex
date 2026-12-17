# Agent Workbench: E0/E1 integration-first implementation brief

Status: proposed task, 2026-10-25. This document describes future implementation; reading or creating it does not execute it. Start when the owner requests E0/E1 implementation. Existing authorization persists; do not request the already specified React/TypeScript and Node.js/TypeScript direction again.

## Objective

Prove that the same local UI works as a packaged React component and inside a plain HTML host through an iframe, without adopting Workshop AI's shell or altering its working Python runtime. Use synthetic agents/skills only. Integration is the product's primary acceptance condition.

## Read first

Read application `AGENTS.md`, workspace context, infra security rules and [project definition](project-definition.md), [frontend plan](frontend-plan.md), [backend/infrastructure plan](backend-and-infrastructure-plan.md), [review/readiness](review-and-readiness.md). Inspect Git status, manifests, lockfiles and existing build/test configuration. Preserve unrelated/concurrent changes. Use `engineering-lifecycle`, JS/TS, applicable React/design/accessibility and dependency-review guidance.

## Ownership and scope

Work inside `applications/workshop-ai/`, except concise documentation-map updates:

| Area | Owned deliverable |
|---|---|
| `packages/contracts`, `packages/client` | Minimal versioned resource/capability/error schemas; injected transport, cancellation and safe errors |
| `packages/react-ui` | Public `AgentWorkbench` synthetic library/detail, scoped styles and Spanish messages |
| `packages/server`, `apps/web` | Minimal Node/TS loopback server, synthetic API, standalone/control and dedicated embed page |
| `examples/react-host`, `examples/html-host` | External packed-package React consumer and built-iframe plain HTML consumer |
| Build config, module rules, docs/maps | Reviewed workspace tooling, narrow stack/rule reconciliation, integration guide and evidence |

Delegated workers receive explicit non-overlapping ownership and must not revert other edits. No new repository is needed.

## E0: record the concrete first-slice decisions

1. Freeze public component/transport/bridge APIs, fixture schema, package boundaries, tested runtime/toolchain versions and existing npm lockfile strategy. Identify any shared-root configuration change and its legacy regression checks.
2. Record the E1-relevant D-AW-03…07 decisions and a narrow module-specific rule amendment allowing Node and `/embed`. Preserve legacy Python and `wai` rules outside that scope. Later retention, provider and sandbox decisions may be explicitly deferred; they cannot block fixture-only E1.
3. Review exact added packages, licenses and install scripts before adoption; obtain installation authorization only where session authorization is absent. No dependency is preapproved merely by this brief.
4. Freeze one-time bootstrap binding, nonce/expiry/attempt limits, repository-scoped read capabilities, revocation/restart behavior, exact Host/Origin/frame policy and minimal bridge. The launcher authorizes one fixed exact owner-page Origin before bootstrap; host origins are enrolled only after that owner pairs. Bootstrap must match that fixed Origin, code and nonce; no general Origin exception. E1 exposes no filesystem-edit, run or promotion endpoints. Reject absent/null Origin on mutating browser requests; no HTTP token-only bypass.
5. Plan one server listener: all built host fixtures are served as independent consumers under separate paths by the Node process. If a second browser origin is needed, test explicit `localhost` and `127.0.0.1` origins at the same port against that one listener with validated Host/origin allowlists. Do not add another service. Run only when the legacy server is not running; ask before terminating any existing process unless already authorized. If the environment cannot support this test, report missing evidence rather than broadening origins.

Exit: no unresolved E1 architecture/security/dependency blocker; decisions and module-specific rules are recorded. Owner review of concrete proposals follows existing project gates, without repeated confirmation for already authorized choices.

## E1: build the embedding proof

1. Implement shared contracts/client and a synthetic read API. No repository scan, private-state access, real agent definitions, AI calls or client launches.
2. Implement library/detail selection and loading, empty, malformed, unavailable and authorization-error states. Labels distinguish fixture behavior and unverified runtime capability.
3. Build standalone and `/embed` hosts using the same public UI. Keep control/standalone pages unframeable.
4. Pack UI/client artifacts and install them into the independent React fixture without internal/source aliases. The HTML fixture loads built `/embed` and an optional framework-neutral bridge; its host has no React dependency.
5. Enforce validated origin/source/version/nonce messages with exact target origins. Bridge cannot request shell/filesystem work, credentials, grants or approvals. Pairing grants only synthetic read scope.
6. Write tested integration instructions: prerequisites, package/styles, transport/auth, sizing/themes, lifecycle, allowed origins, blocked capabilities and error recovery.

## Acceptance and verification

- Strict types pass for TypeScript-bearing packages, server, React consumer and any typed bridge. Production/asset builds and browser smoke checks pass for both consumers; a plain HTML-only host has no TypeScript check and is recorded as not applicable. Node starts without Python.
- Both hosts display identical synthetic resources without a host database/global store/router replacement. The React example consumes the packed artifact; the HTML example consumes the built embed output.
- Two React instances keep independent selections, requests, IDs, dialogs and caches. Repeat mount/unmount 20 times without duplicated listeners/subscriptions, surviving requests or stale updates.
- Conflicting host CSS does not change host appearance; component styles/overlays/shortcuts remain scoped. Host navigation stays controlled by the host and nested-path assets load.
- Missing/expired/revoked authorization, invalid Host/Origin, absent/null Origin on mutation, forged bridge source/version/nonce and cross-site form/preflight requests fail safely. Bootstrap is single-use and bounded; restart/re-pairing invalidates old capabilities. Tokens never enter URLs, logs or persistent browser storage.
- Library/detail flow works by keyboard at 200% zoom and narrow/wide containers, with visible focus and text status labels. Record manual checks in addition to automation.
- Existing checks relevant to touched shared configuration pass. Independent security/architecture review has no unresolved first-slice blockers. Skipped required checks remain open, with reasons.

## Boundaries and stop conditions

Do not implement discovery, editing, persistent evaluations, provider adapters, training, sandbox workers, legacy cutover or user-wide installation in E1. Do not inspect credentials, client sessions, notes or conversations. No deletes, repository moves, commits, pushes, publication, unapproved installation or paid calls.

If a required property cannot be demonstrated, keep completed work and report the exact missing evidence. Never disable a safeguard to pass. The current documentation request itself authorizes none of these future runtime steps.

## Report and rollback

Record decisions, changed areas, checks actually run/results, tested integration instructions and remaining risks. Isolate the new module so rollback disables its launcher and restores only this task's reviewed configuration changes, preserving unrelated edits and the legacy Python launch. Mark E1 ready for owner acceptance only when evidence exists; it is not full Workbench completion.
