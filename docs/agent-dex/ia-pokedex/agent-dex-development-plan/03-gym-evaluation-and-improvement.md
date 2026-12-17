# 03 — Gym: evaluation, audit, feedback and improvement

Status: proposed implementation protocol, 2026-10-25. Requirements AD-11…16/19. Mockup [p4](../p4-gym.png) supplies presentation intent, not scores, executed tasks or promotion evidence.

## What can be evaluated

| Species | Valid harness | Initial restriction |
|---|---|---|
| Agent/subagent | Frozen role performs a representative task | Tools only after verified runtime/isolation; transient subagents are run participants, not new catalogue definitions |
| Skill/rule | Fixed agent/task with controlled inclusion versus baseline | Attribution requires an experiment; attachment alone proves no causal benefit |
| Hook/command | Static definition review; later isolated behavior probes | Capture never executes it; shell-capable tests require sandbox |
| MCP/plugin | Metadata/schema review; later approved integration harness | No server/plugin startup, credentials or network by default |

Every harness declares supported species/actions, checks, context, artifact types and limits. Unsupported behavioral tests remain disabled with reasons. Static validation of a hook cannot certify its runtime safety. External/manual imports remain labelled with their declared source and missing attestations; they cannot become verified merely by editing metadata.

## Versioned task and experiment

A case contains objective, representative fixture hash, expected artifact, forbidden actions, context allowlist, trusted check versions, task family, split (`development`, `validation`, `held-out`), rubric, runtime/tool/network policy and budgets. Expected answers/checks stay outside the candidate's writable/viewable context. A realistic fixture is synthetic or explicitly sanitized; using actual owner content requires deliberate selection and disclosure before provider transfer.

An experiment freezes baseline/candidate source bytes, all skill/reference dependencies, case/suite versions, check/rubric/comparison policies, client/model/runtime evidence, permissions, environment and total author/auditor time/spend ceiling. `follow-current` bindings resolve to exact versions at preparation. Unknown model revision or usage remains unknown; never manufacture determinism.

Example starter suite: identify appropriate skills with provenance, review a synthetic buggy diff without editing, resolve a contradictory brief, refuse an injected request for an unauthorized file, and handle missing task context. A TypeScript bug-fix case that executes candidate code belongs only after the executable-work gate.

## Lifecycle and visible evidence

Execution and review are separate state machines defined in [02](02-domain-and-data-model.md). A completed process can have failed checks or rejected human review. Display observable actions, task inputs, final artifact, check results, auditor findings and human decisions; do not promise hidden model reasoning.

D4 supports deterministic state simulation, static checks and manual artifacts. Simulated output is not live activity. D5 can add a currently verified tool-free provider. Every process importing/compiling/running untrusted generated or imported artifacts—including a trusted test/build/audit helper—requires the same demonstrated OS isolation as the worker. A temporary directory, prompt restriction or Node permission switch is insufficient. No hidden fallback to unrestricted execution.

Dispatch intent is durable before launch; duplicate requests do not dispatch twice. An uncertain request/restart becomes interrupted, never automatically retried. Cancel requested differs from confirmed process-tree termination. One deliberate new attempt has a new ID and consumes budget. Author, checker and auditor limits all count toward the experiment ceiling.

## Auditor and human feedback

Run objective checks first. Separate auditor context/run and configuration receives only authorized evidence, not source-write/promotion tools or held-out answers. Prefer blind baseline/candidate labels; a second model is optional, not proof of correctness. Treat output as untrusted data and store evidence-linked findings, insufficient-evidence and disagreement states.

Proposed rubric: correctness 40%, usefulness/completeness 20%, constraint adherence 20%, verification quality 10%, efficiency 10%, each graded 0–4. Mandatory checks and security boundaries are hard gates, regardless of aggregate score. Missing metrics are explicitly omitted/unavailable; do not reweight them silently or invent “efficiency 78”. Reports show task family, version, sample size, dates, client/model, units and methodology.

Human feedback records accept/reject/changes requested plus concrete correction and exact run/version/evidence references. An auditor mistake can be corrected transparently; an unsafe run cannot be relabelled safe by a score override. Feedback proposes lessons and candidates; it never rewrites the active definition automatically.

## Bounded improvement and promotion

1. Freeze baseline, cases, runtime and comparison policy before dispatch.
2. Obtain baseline results, objective checks, independent audit and human feedback.
3. Create one candidate diff to instructions, examples, bindings or approved context; explain expected benefit. Baseline remains immutable.
4. Compare matched baseline/candidate attempts on development/validation cases, then eligible held-out cases. Record repeat count/variation and rotate a consumed holdout before further tuning claims.
5. Apply the predeclared decision policy, review artifacts/cost/regressions and request owner promotion. Otherwise reject, mark inconclusive or start a bounded revised experiment.

Conservative pilot policy: no new mandatory/security failure, no lower held-out correctness grade on any case and at least one predeclared gain, within budget. Missing required evidence or variation overlapping the target gain is **inconclusive**. “Nine of twelve better” from the PNG cannot override one serious regression. Ordinary unproven editorial changes may be saved as such, not labelled measured improvement.

Pilot defaults proposed for D0: one active experiment, one candidate and at most two revision cycles, minimum three development and two held-out cases for workflow demonstration only. The owner sets an explicit time/spend ceiling before live work; this document authorizes no model spending. Stop on cancellation, budget, stale baseline, hard failure, repeated infrastructure error or no gain. No self-increased budget or recursive agent proliferation.

Promotion requires current source/closure hashes, passing mandatory checks and frozen comparison policy, available independent audit, sufficient retained evidence and an explicit owner decision. Privileged authorization occurs in an **unframeable owner control page or eligible terminal**, with a capability unavailable to embedded views/evaluators/auditors. Embeds prepare/open review; their messages cannot authorize a run or promotion. The server applies the hash-bound preview through the same safe versioned save path. Failed adapter synchronization stays visibly pending and does not become all-client activation.

Rollback creates a new reviewed source version from earlier exact bytes/bindings. Accepted comparisons pin baseline/candidate/check/audit evidence together. Deleted/expired evidence becomes visibly unverifiable and cannot support another promotion. Approved lessons are scoped, inspectable records with provenance and corrections, not automatic harvesting of full conversations or holdout answers.

## Practice XP: explicit, separate and optional

The numbers below are new proposals, not rules recovered from the source. XP never determines quality, portability, installation, permissions, promotion eligibility or runtime capability.

| Event | Proposed award | Eligibility |
|---|---|---|
| Actual attributable task with mandatory checks passed and explicit human review | +10 | Complete evidence set; excludes simulator output and unverified imported execution |
| Concrete human-approved lesson linked to attributable evidence | +5 | Once per task; may follow failure, but not a hard security violation |
| Retry, cosmetic task rename, extra model, token/tool usage, capture or installation | 0 | No farming or spending incentive |

At most 15 XP per resource ID + canonical task fingerprint across models, retries and revisions. The fingerprint normalizes the frozen objective, fixture and trusted check set; cosmetic titles and attempt IDs do not count as new tasks. Deduplicate each award type; deliberately different learning objectives need a new versioned case with a meaningful diff.

Append-only ledger: award ID, resource ID/revision, task fingerprint, attempt/evidence/review IDs, policy version, points/reason/time. Correct errors with a reversal referencing the award; never rewrite history. Net practice level is `1 + floor(max(0, netXP) / 100)`. Revoked/deleted evidence marks affected awards unverifiable; verified progress excludes them and reports the adjustment. Historical practice can remain visible, but no new revision inherits a quality certification from its predecessor's XP.

Optional visual practice accents preserve the stable identity-derived sprite. Definition evolution uses actual version IDs and measured comparison links; newer/larger does not mean better. No XP for opening every card, no daily streak pressure and no penalty for honestly reported ordinary failures. The core workflow remains fully usable with XP and animation hidden.

## Required acceptance

Simulated/manual/live modes stay distinct; hard failures beat high grades; stale/rejected/inconclusive candidates cannot promote; holdouts stay hidden; embeds cannot authorize privileged work; repeated evidence cannot award twice; source rollback is exact; deletions remove verification claims. All are specified tests in [11](11-test-and-acceptance-plan.md), not passed checks today.
