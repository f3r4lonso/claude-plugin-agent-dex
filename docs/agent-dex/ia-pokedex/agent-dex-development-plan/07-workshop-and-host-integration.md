# Agent Dex: Workshop and reusable host integration

Status: proposed implementation contract, 2026-10-25. Primary owner requirement: integrate easily into other applications. Proposed implementation home: `applications/workshop-ai/agent-dex/`. This documentation does not change existing application rules, install dependencies, replace Python or authorize a runtime launch.

## 1. One module, multiple hosts

Agent Dex is a local web module built with React and TypeScript plus a Node.js/TypeScript backend. The standalone application and Workshop section consume the same public UI. A host need not adopt Workshop's router, database, Python server, directory layout or complete shell.

| Workspace area | Contract |
|---|---|
| `packages/contracts` | Versioned DTOs, runtime schemas, errors/capabilities/events; no React or Node filesystem imports |
| `packages/client` | Typed injected transport, request cancellation and subscription handling; no global credentials or selected-root singleton |
| `packages/react-ui` | Public `AgentDex` component, scoped styling and Spanish message catalogue; no host router/store requirement |
| `packages/core`, `packages/server` | Domain/storage policies and authenticated local API/static/embed transport |
| `packages/runner` | Optional verified evaluation adapters and isolation; UI mounting never requires it |
| `apps/web` | Thin standalone/control and `/embed` hosts; no exclusive business logic |
| `examples/react-host`, `examples/html-host` | Independent package/iframe consumers and integration evidence |

Keep this as an isolated npm workspace. Preserve the legacy app's existing lockfile and commands unless a specific reviewed change is necessary. Node must start without Python. Python/`wai` interoperability is an optional bounded adapter, not a hidden prerequisite. Choose/pin supported versions and review new dependencies at D0; do not promise universal React compatibility.

## 2. React component contract

The component accepts an injected transport, opaque repository identity, optional controlled selection/view, locale, semantic theme tokens, density and instance identity. Callbacks report navigation requests, resource changes, dirty-state changes, safe errors and run completion. Capabilities guide presentation only; the server authorizes every request.

React/React DOM are peer dependencies, not duplicated in the UI bundle. Stable focused exports may follow after real consumer demand; the initial supported entry is `AgentDex`. The host imports the documented stylesheet and provides container dimensions. Supported sizes, API/package versions and error behavior belong in the integration guide.

Isolation requirements:

- Memory navigation by default; no global URL/hash/history changes or host router replacement. Host URL synchronization is opt-in through callbacks.
- CSS Modules, an instance root and `--agent-dex-*` tokens; no global resets, body/heading/button rules, remote fonts or global animations. Portals stay inside an instance-owned overlay target.
- Instance-local providers, selection, draft/request state and accessible IDs. Cache identity includes backend, repository, resource and revision. No singleton credential/query/draft stores.
- Scoped, configurable shortcuts; no interception outside component focus or inside text editing. The module does not install a global unload handler; dirty-state callbacks let the host choose its own navigation guard.
- Unmount aborts requests and removes observers/listeners/subscriptions; stale responses cannot update removed instances. Closing the panel does not cancel a durable server job. A deliberate Stop action uses the run API.

Same-page React shares the host's trust boundary. Namespaced CSS prevents accidental interference, not a hostile host. Host components cannot authorize extra filesystem roots or tools by changing props.

## 3. Non-React iframe contract

Plain HTML and other frameworks embed the local `/embed` application. No React dependency is required in the parent. A custom element is deferred until a demonstrated consumer need justifies a third distribution mode.

Only `/embed` permits framing by exact enrolled loopback parent origins. Standalone/control pages remain unframeable. Change CSP `frame-ancestors` and any conflicting frame header only on the reviewed embed response, never globally on the legacy app. Frame permissions and CORS are independent: the iframe calls its own API origin; React hosts may use an injected same-origin proxy or separately paired exact CORS origin.

The optional bridge protocol is **`agent-dex.embed.v1`**. Freeze its runtime schema at D0:

| Field / message | Requirement |
|---|---|
| Envelope | Protocol version, instance ID, message type, request/correlation ID where needed, handshake nonce and schema-validated payload |
| `ready` / `initialize` | Establish expected source/origin/instance/nonce; parent provides only supported presentation/selection values |
| `resize` | Bounded recommended size; host decides actual layout |
| `theme`, `locale`, `navigate` | Validated presentation or safe resource/view identities, never raw paths |
| `dirtyChanged`, `selectionChanged`, `runCompleted`, `error`, `requestClose` | Minimal safe metadata; no prompt/artifact content, credentials or authority transfer |

Validate exact `event.origin`, `event.source`, protocol, instance and nonce. Send with exact `targetOrigin`; reject wildcard/opaque-origin fallback and unknown messages. Do not expose generic API forwarding, shell/file commands, grants, run approvals or promotion through the bridge.

The iframe URL may contain only non-secret view/resource identifiers. Tokens never enter URLs, logs or persistent browser storage. Pairing/bootstrap, expiry/revocation and repository/action scope follow the backend security contract. An embed cannot enroll its own origin or expand its grant.

## 4. Human authority and local operation

The launcher fixes the exact owner-page Origin before bootstrap; later host enrollment happens in that trusted owner flow. Owner controls issue separate short-lived scoped browser capabilities. Embed permissions default read-only; ordinary resource-edit scope is explicitly paired to a trusted host and repository.

A trusted parent can overlay its iframe. Therefore enrollment, grant expansion, run authorization and candidate promotion require an **unframeable owner control page or eligible terminal**, with a separate owner capability never issued to embeds. Embedded views prepare requests and open review; their edit token/messages cannot approve them. Typed confirmation is not protection against malicious same-user OS code. Execution isolation remains a separate gate.

Use one loopback listener, validated Host/Origin and authenticated sensitive reads/writes. No blanket localhost trust, LAN/cloud embedding or arbitrary filesystem endpoint. Reject absent/null Origin for browser mutations. Preserve existing security goals while recording module-specific rules at D0; never silently weaken Python/`wai` restrictions.

## 5. Workshop adoption and delivery order

Workshop may replace its current Agentes y Skills presentation with an Agent Dex section **at D7**, consuming the same packed/public component. Its navigation selects the section and supplies an adapter; Agent Dex retains its own instance boundaries. Existing editor/versions/canonical-file behavior supplies specifications and fixtures, not a reason to import Python into browser packages.

| Phase | Integration gate |
|---|---|
| D0 | Record Node/embed scope, package/transport/bridge schemas, exact host pairing and dependency decisions |
| D1 | Synthetic gallery/detail in standalone, packed React consumer and built HTML iframe; no real-resource scan or provider calls |
| D2–D3 | Read all eight species; edit agents/skills only through shared API contracts |
| D4–D6 | Add durable Gym, verified provider/sandbox and promotion without making host mounting depend on those services |
| D7 | Adopt in actual Workshop host with regression evidence, backup/cutover plan and rollback |

D1 examples must not consume source aliases into private modules. Serve built consumers under separate paths on one Node listener; a second exact loopback origin, if required, needs explicit validation. Do not terminate an existing listener or replace Python as an incidental setup action.

## 6. Integration acceptance

Demonstrate both hosts without changing Agent Dex source, replacing host routing or adding a host database/global store. Mount two React instances and prove separate selections, IDs, drafts, requests and overlays. Repeat mount/unmount 20 times without duplicate subscriptions or stale updates. Test conflicting host CSS, nested asset paths, authentication expiry/revocation, denied origins and forged bridge messages.

Record keyboard/screen-reader, unobscured focus,320 CSS-pixel reflow,200% text/400% browser zoom, user spacing/fonts/forced colours and reduced-motion checks in both hosts. Pairing supports paste/autofill; expiry preserves drafts without replaying actions. Prove that no embed/bridge capability can authorize grants, runs or promotion. Typecheck TypeScript-bearing packages; HTML receives asset/build/browser checks, not a fictitious TypeScript result.

The guide must document prerequisites, package/styles, transport/authentication, sizing/theme tokens, dirty-state navigation, lifecycle cleanup, errors, allowed origins, blocked capabilities and upgrade compatibility. A proposed under-30-minute second-host exercise is a target to measure, not a current result. D7 acceptance additionally requires real Workshop navigation/regression and owner first-use evidence.
