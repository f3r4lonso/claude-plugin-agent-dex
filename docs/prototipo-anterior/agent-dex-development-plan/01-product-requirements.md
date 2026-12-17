# 01 — Agent Dex product requirements

Status: proposed consolidated baseline, 2026-10-25. Sources and conflicts: [13](13-source-analysis-and-review-log.md). Architecture decisions: [10](10-decisions-risks-and-readiness.md).

## Purpose and scope

Help the owner find, understand and safely improve the AI resources used in a selected repository. Present a recognizable pixel-art collection with Workshop, Cliente and Gym views, while making its working UI easy to embed in other applications. Local single-owner use is the initial deployment; user-facing text is Spanish and technical documentation is English.

React + TypeScript and Node.js + TypeScript preserve the owner's direct stack requirement. Workshop AI is the first intended host, using the same public component contract as another React application. Its existing Python server, `wai`, accepted features and restrictions remain in place until reviewed adoption. The plan is not a full Workshop rewrite or a public hosting service.

## Vocabulary that prevents misleading UI

| Term | Definition |
|---|---|
| Entity/resource | One stable source definition or curated catalogue record; same name does not imply same identity |
| Eight visible species | Agente, Subagente, Skill, Hook, Comando, MCP, Regla, Plugin |
| Resource kind | Seven stored kinds: `agent`, `skill`, `hook`, `command`, `mcp`, `rule`, `plugin`; subagent is an agent role facet, not an automatic duplicate of a definition |
| Workshop/Cliente level | Structural portability across the fixed four-client comparison set; not installation, repository ownership or proficiency |
| Comparison set | Claude Code, Codex, Copilot and Gemini. Changing this set versions the projection policy rather than silently changing historical results |
| Sin verificar | Incomplete mapping/evidence. Unknown compatibility cannot be displayed as an unsupported client or a confirmed exclusive feature |
| Visto/Capturado | Seen means opened/inspected; captured means explicitly bookmarked in the local collection. Neither installs or executes anything |
| Definition version | Frozen source bytes and relationships; distinct from the cosmetic experience level |
| Gym | Controlled evaluation and versioned instruction/skill/context improvement; no model-weight retraining |
| XP/experience | Optional engagement history backed by eligible evidence. Never quality, permission, native capability or a promotion criterion |

Workshop view shows fully mapped resources across all four clients, including reviewed adaptations; Cliente shows a selected client's known exclusive/partially shared resources. A visible **Por verificar** group keeps unresolved resources accessible. The exact rule/evidence threshold is fixed in [02](02-domain-and-data-model.md) and [08](08-ingestion-and-client-compatibility.md). Matrix/gallery/list are projections of the same IDs, never competing catalogues.

## Requirements and delivery

| ID | Requirement | First slice | Acceptance cases |
|---|---|---|---|
| AD-01 | Reusable React UI plus local iframe integration, no forced host router/store/database | D1 | T01–T04 |
| AD-02 | Spanish Workshop/Cliente/Gym navigation, search, grouping and gallery/list/matrix | D1 fixture; D2 real | T05–T07 |
| AD-03 | All eight visible species; agents/skills editable first, other species metadata-only | D2; editing D3 | T08, T14 |
| AD-04 | Explicit repository roots, bounded discovery, no home-directory crawl | D2 | T09–T11 |
| AD-05 | Provenance, canonical/generated/read-only diagnostics and exact source versions | D2 | T10–T13 |
| AD-06 | Dated compatibility and independent installed/runtime states per client | D2 | T06–T08 |
| AD-07 | Seen/captured collection states, deterministic sprites chosen from the owner-supplied sheets ([17](17-character-art-assets.md)) and inspectable progress | D2 collection; D6 XP | T07, T23 |
| AD-08 | Edit agent/skill instructions and supported metadata, preserve unknown fields | D3 | T12–T15 |
| AD-09 | Easy add/remove skill associations with context/dependency preview | D3 | T14–T15 |
| AD-10 | Safe save, immutable versions, restore, external conflict and restart recovery | D3 | T12–T16 |
| AD-11 | Versioned realistic tasks, fixture/context/tool/budget manifests and durable run status | D4; live D5 | T17–T19 |
| AD-12 | Objective checks, independent auditor, final artifact and human feedback | D4 static/manual; live D5 | T20–T21 |
| AD-13 | Baseline/candidate comparison, holdouts, explicit promotion and rollback | D6 | T21–T22 |
| AD-14 | Distinguish practice XP from measured quality; no automatic self-modification | D6 | T22–T23 |
| AD-15 | Versioned private persistence, retention, redacted export, backup/restore | D2 onward | T16, T24 |
| AD-16 | Explicitly selected real-use evidence from eligible hosts; no transcript scraping | D4 manual; D7 host | T25 |
| AD-17 | Local auth/origin/embedding controls; protected privileged owner actions | D1 onward | T03–T04, T26 |
| AD-18 | Accessible pixel theme, readable long text, narrow containers and reduced motion | D1 onward | T27–T28 |
| AD-19 | Provider/tool/checker execution only after verified policy and isolation | D5 | T29–T30 |
| AD-20 | Install/adaptation reporting across clients without automatic hook/plugin/MCP execution | D2 read-only; optional later write adapter | T08, T31 |
| AD-21 | Workshop AI adoption as one consumer, preserving accepted legacy behavior | D7 | T32 |
| AD-22 | Bounded, understandable error/recovery states and honest unknown metrics | All | T11, T16, T18–T20 |

Acceptance cases are defined in [11](11-test-and-acceptance-plan.md). Existing AW-01…15 map conceptually to AD-01,04–06,08–19; the new AD set additionally makes the eight species, collection, dual levels, pixel identity and matrix explicit. No historical AW test result proves an AD requirement.

## Main journeys

1. Choose a registered repository, search a resource, inspect its source and four-client evidence; bookmark it without installing.
2. Open a canonical agent, edit instructions or attach/remove a skill, inspect the effective context and affected files, preview/save, and later restore a version.
3. Select a frozen resource/task/client configuration, review context/tools/provider/budget and request owner authorization. Inspect result artifacts, objective checks, audit and feedback separately.
4. Create a candidate from approved corrections, compare against the baseline under a frozen policy and held-out tasks, then request protected owner promotion or reject it.
5. Embed the same package into another host with its own theme/router and transport, without copying internal components or adding the Workshop backend to that host's codebase.

## Boundaries and success

D1 proves integration using synthetic resources. D2/D3 form the resource-manager MVP. D4 makes static/manual Gym workflows useful without live providers. D5/D6 deliver authorized evaluation/improvement only after their gates pass. Catalogue entries for executable infrastructure are not execution permission.

Out of initial scope: cloud sync/hosting, public accounts, multiplayer, unattended model loops, native user-home configuration editing, running all available agents on every task, automatic installation from the internet and Pokémon artwork. An approved scout may research public resources later; finding one does not install it.

Success means actual two-host integration, reliable edits/restart/restore, correct client evidence, usable keyboard flows and at least one authorized evaluation/comparison/human decision for the full product. Faster tokens or higher scores are not assumed. All figures in source PNGs are mock values, not baselines or targets.
