# 14 — D0 decision package (draft for owner approval)

Status: draft, 2026-10-25. **Owner approved the section 2 rule amendment and port 8771 on 2026-10-25; it is applied to `applications/workshop-ai/AGENTS.md`.** **Owner also approved the section 4 package set on 2026-10-25**, subject to the re-resolve and transitive review at install time. **Owner approved using the installed system Chrome (Playwright `chrome` channel, clean temporary profile, no binary download) for browser tests on 2026-10-25.** Only the D1 start authorization remains open. Otherwise nothing here is applied: no rule file, manifest, dependency or code was changed except the documentation pointers listed in section 9. Contracts are in [15](15-d0-contracts.md). Parent plan: [09](09-delivery-plan-and-backlog.md), [10](10-decisions-risks-and-readiness.md), [12](12-implementation-task-brief.md).

## 1. Supersession decision (owner, 2026-10-25)

**Agent Dex replaces Agent Workbench.** Agent Workbench (`applications/workshop-ai/docs/agent-workbench/`) was planning only and is now historical input. Its E0/E1 brief is replaced by D0/D1 ([12](12-implementation-task-brief.md)). Requirement IDs AW-01…15 survive only as traceability to AD-01…22. No code, application or approval existed for Workbench, so nothing needs migration or rollback. The existing Python runtime, `wai`, the 8770 listener and all v2 acceptance history are unchanged.

## 2. Rule amendment (proposed diff for `applications/workshop-ai/AGENTS.md`)

Apply only after owner approval. Two constraints currently forbid D1: "Python 3 standard library only" and "no other daemon or service" with front-end packages needing approval. The amendment is scoped to one folder.

```diff
 - **Constraints:**
   - `wai` and the app server are Python 3 standard library only. Front-end and extension packages need approval
     first (`dependency-license-review` skill).
+  - **Agent Dex exception (decision AD-ADR-001/002, 2026-10-25):** `agent-dex/` is an isolated npm workspace
+    (React + TypeScript UI, Node.js + TypeScript service). The Python-stdlib rule does not apply inside that
+    folder and Agent Dex must not import Python code or be required by `wai`. Its dependencies are exact-pinned,
+    reviewed with `dependency-license-review` and recorded in `agent-dex/docs/dependencies.md` before install.
+    Nothing outside `agent-dex/` may gain a Node requirement; the legacy `web/` lockfile and scripts stay untouched.
   - The only network listener allowed is the app's loopback server (D-V2-04), ...
+  - Agent Dex runs one Node loopback listener (127.0.0.1 only, default port 8771) and never runs at the same time
+    as the legacy 8770 listener until the D7 cutover. It refuses to start on an occupied port and never stops
+    another process. Only its `/embed` route may be framed, and only by exactly enrolled loopback origins.
+    Agent Dex adds no daemon, scheduler or second listener.
```

Not amended: `wai` approvals, credential/session-file ban, the write allowlist and the private-data rule. Agent Dex private state (`.workshop-ai/agent-dex/`) joins the allowlist at D2 only, when persistence begins; D1 persists nothing.

## 3. Runtime and toolchain

| Item | Decision |
|---|---|
| Node | 24 LTS line; machine has v24.20.0. `engines.node` = `>=24.0.0 <25`. Node must start the service without Python |
| Package manager | npm 11 (machine has 11.19.0); npm workspaces; committed `package-lock.json`; install with `npm ci --ignore-scripts` |
| Versioning | Exact pins, no ranges. Pin the newest release that is at least 14 days old when D1 installs; re-resolve the table below at that moment |
| Server | Built-in `node:http` only. No Express/Fastify: fewer dependencies and full control of Host/Origin/headers |
| Layout | `packages/{contracts,client,react-ui,core,server}`, `apps/web`, `examples/{react-host,html-host}`; `core` stays a stub in D1, `runner` is not created before D5 |

## 4. Dependency decisions (candidates, checked against public npm metadata on 2026-10-25)

Registry check covered license and direct lifecycle scripts only. Transitive packages, `npm audit` and tarball inspection are **still open** and are part of the D1 install gate.

| Purpose | Package | Version seen | License | Direct install script | Note |
|---|---|---|---|---|---|
| UI | react, react-dom | 19.3.1 | MIT | none | Same as the existing `web/`; peer dependencies of `react-ui` |
| Build | vite | 7.3.7 | MIT | none | Same as `web/`. 8.3.5 exists; stay on 7 for toolchain parity, revisit after D1 |
| Build | @vitejs/plugin-react | 5.2.0 | MIT | none | Same as `web/` |
| Language | typescript | 6.0.3 | Apache-2.0 | none | 7.0.2 (2026-07-08) is only 3.5 months old; revisit after D1 |
| Runtime schemas | zod | 4.6.7 | MIT | none | Released 2026-10-12, under the 14-day rule at time of writing: use the next older release if still under 14 days at install |
| Unit/component | vitest | 5.0.5 | MIT | none | Released 2026-10-19: same age caveat, fall back to the latest 4.x if needed |
| Component | @testing-library/react, jsdom | 16.3.3, 30.1.3 | MIT | none | |
| Browser/iframe | @playwright/test | 1.64.1 | Apache-2.0 | none | Browser binaries are a separate download. Use the installed system Chrome through Playwright's `chrome` channel instead (needs a presence check). Any binary download needs separate approval |
| Types | @types/react, @types/react-dom, @types/node | 19.3.0, 19.3.0, 26.6.5 | MIT | none | Use the `@types/node` major matching Node 24 |

Rejected for D1: any router, state library, CSS framework, UI kit, icon/font CDN, markdown renderer (Markdown is shown as escaped text in D1) and Express-style server.

## 5. Origins, port and hosts

| Role | Value |
|---|---|
| Listener | `http://127.0.0.1:8771` (env `AGENT_DEX_PORT` overrides); bind 127.0.0.1 only, never 0.0.0.0 |
| Owner Origin (fixed by launcher before bootstrap) | `http://127.0.0.1:8771` |
| Accepted Host header | `127.0.0.1:8771` only; `localhost:8771` is accepted solely for pages the enrolled-origin list names |
| Paths | `/` standalone owner control (unframeable); `/embed` (framable); `/examples/react-host/`, `/examples/html-host/` (test consumers) |
| True cross-origin test | HTML host page at `http://localhost:8771/examples/html-host/` frames `http://127.0.0.1:8771/embed`; enrolled parent origin = `http://localhost:8771`. Same port, different origin, no second listener |

If `8771` is taken the service exits with a port-conflict message. If `localhost` resolves to IPv6 only, the cross-origin test is reported unavailable, not worked around.

## 6. Security constants (proposed; D1 tests must prove them)

| Constant | Value |
|---|---|
| Bootstrap code | 128-bit random, shown only in the launcher terminal, single use, expires in 120 s, 5 failed attempts invalidate it |
| Pairing surface | The page states `surface: owner\|embed` in the request; a code of the other kind is refused exactly like a wrong code and only that surface's failure counter moves. (A nonce was dropped in wave 1: a code is single use, so it protected nothing. The embed bridge keeps its own 128-bit handshake nonce.) |
| Owner session capability | In memory only; idle expiry 30 min, absolute 8 h; invalid after restart |
| Embed read capability | Scoped to repository plus `read`; 15 min lifetime, refreshed through the pairing channel; never in URL, storage or logs |
| Enrollment | Only from the unframeable owner page; the launcher flag `--enroll-origin` is accepted for loopback http origins only |
| Request limits | JSON body 1 MiB; per-session 300 requests/min before 429 (raised from 60 during D1: one catalogue load is 7 requests; see [16](16-d1-implementation-record.md)); cursor limit default 50, max 200 |
| Headers on every response | `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, CSP `default-src 'self'; img-src 'self' data:; style-src 'self'; frame-ancestors 'none'` (owner/API); `/embed` replaces only `frame-ancestors` with the enrolled origins |
| Browser mutations | Absent or `null` Origin rejected; exact Origin match; no wildcard CORS |

D2-only values, frozen now so D2 cannot drift: scan depth 12, 5,000 definition candidates, 1 MiB per definition, 50 MiB total, 10 s deadline, one active scan per root; import caps 100 artifacts, 1 MiB each, 10 MiB total, JSON nesting 32; raw logs and unpinned artifacts retained 30 days; canonical versions and decisions retained until deliberate deletion.

## 7. ADR dispositions for D0

| ID | Disposition |
|---|---|
| AD-ADR-001 stack, easy embedding | **Accept** (sections 2–4) |
| AD-ADR-002 Agent Dex identity, module location | **Accept**; supersedes Workbench (section 1) |
| AD-ADR-003 seven kinds, eight species | **Accept** ([15](15-d0-contracts.md) §1) |
| AD-ADR-004 four-client structural portability | **Accept** classification rules in [15](15-d0-contracts.md) §3; installation/runtime evidence stays separate |
| AD-ADR-005 React package and iframe | **Accept** (sections 5–6; [15](15-d0-contracts.md) §4–5) |
| AD-ADR-006 files plus private JSON/blobs | **Accept the direction; persistence deferred to D2** (D1 stores nothing) |
| AD-ADR-007 agents/skills editable first | **Defer to D3**; D1 is read-only |
| AD-ADR-008 static/manual Gym first | **Defer to D4** |
| AD-ADR-009 independent audit, human promotion | **Defer to D4/D6** |
| AD-ADR-010 XP as practice ledger | **Defer to D6** |
| AD-ADR-011 18-colour theme, 14×14 canvas | **Accept for D1 provisionally**; measured contrast and asset provenance are D1 exit evidence |
| AD-ADR-012 Workshop adoption after proof | **Defer to D7** |

## 8. Open items (D0 exit blockers vs later)

Approved by the owner on 2026-10-25: (1) rule amendment and port 8771, applied; (2) the section 4 package set, subject to re-resolve and transitive review at install time; (3) system Chrome for browser tests.

Still needed: the explicit owner authorization to start D1 implementation ([12](12-implementation-task-brief.md)).

Not blocking D1: security reviewer verdicts for ADSEC-02/03 (they target D2 parsers), final link/index checks of [13](13-source-analysis-and-review-log.md), real provider and sandbox choices (D5).

## 9. Documentation pointers changed with this draft

`README.md` of this plan (two new rows), `WORKSHOP-CONTEXT.md` and `INDEX.md` (Agent Dex entry, Workbench marked superseded), and a status line on `applications/workshop-ai/docs/agent-workbench/README.md`. No other file was edited.
