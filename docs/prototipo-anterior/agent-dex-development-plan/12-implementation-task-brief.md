# 12 — Agent Dex: first implementation task

Status: proposed D0/D1 task, 2026-10-25. **Do not execute during documentation preparation.** Start when the owner authorizes implementation. Existing authorization persists; do not ask again for the already specified React/TypeScript, Node.js/TypeScript and easy-embedding direction.

## Objective and context

Build the smallest recognizable integration proof: reusable Agent Dex UI, minimal local Node service, standalone shell, independent React consumer and plain HTML iframe consumer. Workshop is the first intended real host at D7; D1 proves reusable boundaries before adopting its navigation or replacing anything.

Read [01](01-product-requirements.md), [04](04-architecture-and-infrastructure.md), [05](05-api-and-events.md), [06](06-ui-ux-and-pixel-design.md), [07](07-workshop-and-host-integration.md), [09](09-delivery-plan-and-backlog.md), [10](10-decisions-risks-and-readiness.md), [11](11-test-and-acceptance-plan.md) and applicable workspace/project rules. Parent plans are source material; their conflicting Python/no-embedding statements do not override direct requirements.

## Scope and ownership

Proposed code home: `applications/workshop-ai/agent-dex/`, an isolated npm workspace. Inspect existing Git status, manifests, lockfiles and rules first. Preserve unrelated/concurrent work.

| Responsibility | Exclusive area |
|---|---|
| Integrator | Workspace manifest/lockfile/scripts, scoped rule amendment and evidence |
| Contract/backend owner | `packages/contracts`, `packages/client`, minimal `packages/server` |
| UI owner | `packages/react-ui`, instance-scoped styles/assets |
| Integration owner | `apps/web`, `examples/react-host`, `examples/html-host` |

One person owns shared schemas/configuration at a time. Delegate only when useful and authorized; workers are not alone and must preserve others' edits. Agree interfaces before parallel edits. Apply engineering lifecycle, JS/TS, relevant React/design/accessibility and dependency/license-review guidance. Never execute a discovered resource installer/script.

## D0: freeze first-slice contracts

1. Record the narrow module-rule amendment allowing Node and a dedicated embed route. Preserve legacy Python, `wai`, listener, approval and data protections outside that scope.
2. Choose supported reviewed runtime/toolchain/package versions and lockfile strategy. Review licenses/install scripts before adoption; request only authorization still missing.
3. Freeze minimal DTOs, resource identities, compatibility fixtures, `AgentDex` props/callbacks and `agent-dex.embed.v1` schema.
4. Define the fixed launcher-authorized owner Origin before bootstrap, one-time code/nonce/expiry/attempt limits, later host enrollment, exact Host/frame/CORS allowlists, read-only scopes and revocation/restart behavior. Bootstrap never bypasses Origin validation; embeds never receive owner authority.
5. Use one Node listener for built standalone/React/HTML consumers under independent paths. If true cross-origin tests need it, validate explicitly configured `localhost` versus `127.0.0.1` at that one port. Do not add another daemon or terminate an existing process without authorization; report unavailable tests rather than broaden trust.

Exit: D1-relevant decisions, dependencies and scope-specific rules are recorded without unresolved first-slice blockers. Later discovery/persistence/live-Gym choices may remain explicitly deferred.

## D1: implement the integration proof

1. Build versioned schemas/injected transport and loopback synthetic read API; Node starts without Python.
2. Implement public `AgentDex`, Spanish Workshop/Cliente/Gym navigation, search/grouping, gallery/list, recognizable cards/detail and a small semantic matrix.
3. Include eight displayed species across seven kinds; Subagent is an agent facet, never duplicate inventory.
4. Provide native/adaptable/unsupported/unknown four-client fixtures, with installation/runtime evidence separate and unclassified resources reachable.
5. Seen/capture is an in-memory bookmark demonstration, explicitly not restart-persistent; no installation, execution or tool grant.
6. Build thin standalone/embed consumers of the public UI. Gym remains clearly unavailable or demonstrational and starts no evaluation.
7. Pack the React artifact and consume it externally; HTML loads built iframe output without a parent React dependency. Internal/source aliases cannot prove external packaging.
8. Write tested integration instructions for prerequisites, styles, transport/auth, sizing/theme, lifecycle, errors and compatibility.

## Required evidence

- T01–T04: packed React and HTML iframe, independent instances,20 mount/unmount cycles, exact auth/origin/bridge checks and unframeable owner controls.
- T05–T08 in fixture scope: consistent IDs/selection across views, four-client truth table, reversible capture without execution, eight species/seven kinds without duplication. Real discovery/persistence/activation remain unverified.
- T26: every synthetic ID repository/action-scoped; no shell/file/URL proxy/self-grant. Malicious text/HTML/SVG/link fixtures render inertly; no remote asset loads.
- T27–T28: keyboard/focus/screen-reader,320-pixel reflow,200% text/400% browser zoom, actual contrast and reduced motion in both consumers. Required missing manual evidence remains open.
- Strict types on TS-bearing code, production/package builds and meaningful schema/component/browser checks. HTML gets asset/browser checks, not fictional typechecking. Test nested asset paths, conflicting CSS, host navigation, expiry/revocation and Node-only launch. Run relevant legacy regression checks only when shared config changes.

Exit: applicable checks pass and independent review has no first-slice blocker; provide runnable tested integration instructions. D1 is not full-product acceptance.

## Boundaries, failure and report

Do not scan real roots, read private data, persist collection history, edit agents, sync clients, execute executable species, call models, award XP, promote or adopt actual Workshop UI. No credentials/session inspection, existing-process termination without authorization, publication, commit, push or directory relocation.

If blocked, preserve safe work, identify the precise missing decision/evidence and keep the capability disabled. Never weaken security or disguise fixtures as live features. Record decisions, changed areas, checks actually run/results, limitations, integration steps and rollback that restores only this task's changes. Report outcomes in English and request slice acceptance only after its evidence exists.
