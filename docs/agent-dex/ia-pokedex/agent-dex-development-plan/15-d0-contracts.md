# 15 — D0 contracts for the D1 integration proof (draft)

Status: draft, 2026-10-25. Freezes only what D1 needs; everything else stays in [02](02-domain-and-data-model.md), [05](05-api-and-events.md), [07](07-workshop-and-host-integration.md), [08](08-ingestion-and-client-compatibility.md). Decisions and constants: [14](14-d0-decision-package.md). Notation is TypeScript-like for readability; the runtime source of truth will be Zod schemas in `packages/contracts`, with golden JSON fixtures.

## 1. Taxonomy

```ts
type ResourceKind = 'agent' | 'skill' | 'hook' | 'command' | 'mcp' | 'rule' | 'plugin';   // 7
type Facet = 'subagent';                                                                    // only facet in v1
type Species = 'agent' | 'subagent' | 'skill' | 'hook' | 'command' | 'mcp' | 'rule' | 'plugin'; // 8, derived
// species = kind === 'agent' && facets.includes('subagent') ? 'subagent' : kind
type ClientId = 'claude-code' | 'codex-cli' | 'copilot-cli' | 'gemini-cli';                 // fixed reference set
```

A subagent is the same resource as its agent: one ID, one card chosen by presentation, never a duplicate in counts or filters.

## 2. D1 wire DTOs (`/api/v1`, JSON UTF-8)

```ts
type Digest = `sha256:${string}`;            // 64 lower-case hex
type Classification = 'workshop' | 'client' | 'unclassified';
type Mapping = 'native' | 'adaptable' | 'unsupported' | 'unknown';

interface ResourceSummary {
  id: string;                  // opaque, server-issued
  repositoryId: string;        // opaque
  kind: ResourceKind;
  facets: Facet[];
  species: Species;
  functionTag?: 'code-review' | 'testing' | 'git' | 'documentation' | 'security' | 'refactor' | 'frontend' | 'backend'; // picks the tool a character holds (17 §5)
  name: string;                // untrusted text, always escaped
  summary: string;             // untrusted text, max 280 chars
  classification: Classification;
  classificationReason?: 'all-four-positive' | 'positive-subset' | 'unknown-mapping'
                       | 'contradictory-evidence' | 'no-positive-mapping';
  currentRevisionId: string;
  diagnostics: { code: string; messageKey: string }[];   // no source fragments
}

interface ResourceDetail extends ResourceSummary {
  revisionDigest: Digest;
  relationships: { type: 'uses-skill' | 'member-of'; resourceId: string }[];
  bodyPreview: string;         // synthetic text in D1, rendered escaped only
  readOnlyReason?: 'd1-fixture' | 'unsupported-kind';
}

interface ClientProjection {
  clientId: ClientId;
  mapping: Mapping;
  installation: 'not-installed' | 'generated' | 'installed' | 'drifted' | 'unknown';
  runtime: 'unverified' | 'verified' | 'stale';
  evidenceIds: string[];
  verifiedAt?: string;         // UTC RFC3339
  limitations: string[];       // message keys
}

interface Page<T> { items: T[]; nextCursor?: string; coverage?: { complete: boolean; reason?: string } }
interface ApiError { error: { code: string; messageKey: string; requestId: string; retryable: boolean; details?: unknown } }
```

D1 routes (all GET unless stated; read scope; pagination and error rules as in [05](05-api-and-events.md) §1):

| Route | Result |
|---|---|
| `/health` | `{status:'ok'}`, no content, no auth |
| `/capabilities` | API/schema/package versions, `fixtureMode:true`, disabled-feature list |
| `/species` | The 8 species with kind mapping |
| `/resources` | `Page<ResourceSummary>`; query `repositoryId, kind, facet, classification, clientId, q, view=all\|workshop\|client` (default `all`), `limit, cursor` |
| `/resources/{id}` | `ResourceDetail` with `ETag` |
| `/clients`, `/clients/{id}/projections` | Client registry; `Page<ClientProjection & {resourceId}>` |
| `POST /session/bootstrap`, `DELETE /session` | `{code, surface}` exchange → scoped capability (the code must be of the stated surface); revocation |

Filter rules are exactly [05](05-api-and-events.md) §1: authorized scope, then repository, then view, then explicit filters; conflicting `view` and `classification` is 400; `clientId` never removes unknown mappings. No write routes exist in D1; collection capture is client-side, in memory, and never calls the server.

## 3. Classification truth table (AD-ADR-004)

Inputs: the four mappings. `stale` or `contradictory` evidence downgrades the affected mapping to `unknown`.

| Mappings | Result | Reason |
|---|---|---|
| all four in {native, adaptable} | `workshop` | all-four-positive |
| 1–3 in {native, adaptable}, every other `unsupported` | `client` | positive-subset |
| any `unknown`, with or without a positive mapping | `unclassified` | unknown-mapping |
| contradictory evidence for any client | `unclassified` | contradictory-evidence |
| all four `unsupported` | `unclassified` | no-positive-mapping (D0 decision: neither view applies; still reachable in `all`) |

Installation and runtime never change the classification. Golden fixtures cover every row, plus one resource per species.

## 4. React component contract (`packages/react-ui`)

```ts
interface AgentDexProps {
  transport: AgentDexTransport;            // injected; no global credentials
  repositoryId: string;                    // opaque
  instanceId?: string;                     // default: generated; namespaces ids/overlays
  view?: 'workshop' | 'client' | 'gym';    // controlled; Gym shows an unavailable state in D1
  onViewChange?(v: 'workshop' | 'client' | 'gym'): void;
  selectedResourceId?: string | null;      // controlled selection
  onSelectionChange?(id: string | null): void;
  locale?: 'es';                           // only Spanish catalogue in v1
  theme?: Partial<Record<`--agent-dex-${string}`, string>>;
  density?: 'comfortable' | 'compact';
  assetBaseUrl?: string;                   // serve the sprite files yourself (default: bundled)
  onDirtyChange?(dirty: boolean): void;    // reserved; always false in D1
  onError?(e: { code: string; requestId?: string }): void;
}
interface AgentDexTransport {
  request<T>(req: { method: 'GET'; path: string; query?: Record<string, string>; signal: AbortSignal }): Promise<T>;
}
```

Peers: `react` and `react-dom` 19. Entry: `AgentDex` plus the stylesheet `agent-dex.css`. No router, no global store, no body or heading rules, no remote fonts, memory navigation only. Unmount aborts requests and removes listeners. Capabilities shape presentation only; the server authorizes.

## 5. Embed protocol `agent-dex.embed.v1`

Envelope for every message: `{ protocol:'agent-dex.embed.v1', instanceId, type, nonce, requestId?, payload }`. Unknown `type`, extra fields, wrong protocol, wrong instance, wrong nonce, wrong `event.origin` or wrong `event.source` are dropped silently and counted (no echo). `postMessage` always uses the exact `targetOrigin`; `*` and opaque origins are rejected.

| Type | Direction | Payload |
|---|---|---|
| `ready` | embed → parent | `{}` |
| `initialize` | parent → embed | `{ view?, selectedResourceId?, locale?, theme?, density? }` presentation values only |
| `resize` | embed → parent | `{ height: number }`, 120–4000 px; the parent decides the layout |
| `theme`, `locale`, `navigate` | parent → embed | validated presentation or `{ view, resourceId? }` ids, never paths |
| `selectionChanged` | embed → parent | `{ resourceId: string \| null }` |
| `dirtyChanged` | embed → parent | `{ dirty: boolean }` |
| `error` | embed → parent | `{ code, requestId? }` |
| `requestClose` | embed → parent | `{}` |
| `runCompleted` | reserved | not emitted before D4 |

Nonce handshake: the embed generates a 128-bit nonce, sends it in `ready`; the parent must echo it in `initialize`. No message can carry a token, grant, run approval, promotion, server path or generic API call.

## 6. Synthetic fixtures for D1

- 16 resources: two per species (one `subagent` per the agent facet), spread so each classification row in section 3 appears at least once, plus one unclassified resource whose only positive mapping is a single client.
- Malicious-text set: names and summaries containing `<script>`, event-handler HTML, an SVG with script, `javascript:` and `data:` links, bidi controls, a 10 000-character string and a remote image URL. They render as inert escaped text and trigger no network request.
- Client projections for all four clients with every mapping, installation and runtime value represented at least once.
- Expected API error cases: bad cursor, limit 0 and 201, conflicting `view`/`classification`, unknown ID, wrong repository scope, expired token, missing/`null` Origin, oversized body.

## 7. Traceability to D1 evidence

| Contract | Proves |
|---|---|
| §1–3 + §6 fixtures | T05–T08 (fixture scope), T26 |
| §4 | T01, T02, T27–T28 (React host, two instances, 20 mount cycles) |
| §5 | T03, T04 (iframe, forged messages, unframeable owner page) |
| §2 bootstrap and headers ([14](14-d0-decision-package.md) §6) | T04 auth, origin and revocation negatives |

Items [05](05-api-and-events.md) defines for D2+ (writes, Gym, events, imports) are out of D1 and return `503 capability_unavailable` or do not exist.
