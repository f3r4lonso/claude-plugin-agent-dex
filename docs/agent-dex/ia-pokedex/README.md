# Workshop AI Agent Workbench

Status: planning baseline, 2026-10-25. Product direction requested by the owner; implementation and migration have not started. Working name: **Agent Workbench**, a reusable module of the existing Workshop AI project.

Build a local web interface to discover, understand, edit and evaluate repository agents and skills. Its most important property is that other applications can embed it easily. Deliver React + TypeScript components and a Node.js + TypeScript local backend. The standalone application is one consumer of the same components, not their architectural parent.

## Read and review

| Document | Purpose |
|---|---|
| [Project definition](project-definition.md) | Scope, functionality, priorities, decisions, critical risks and acceptance |
| [UI development plan](frontend-plan.md) | React integration contract, iframe option, screens, accessibility and UI milestones |
| [Backend and infrastructure plan](backend-and-infrastructure-plan.md) | Node service, resource adapters, persistence, API, security, recovery and delivery |
| [Evaluation and improvement](evaluation-and-improvement.md) | Realistic tasks, auditor, human feedback and controlled candidate promotion |
| [Review and readiness](review-and-readiness.md) | Existing-document reconciliation, independent review findings and implementation readiness |
| [Implementation brief](implementation-brief.md) | Bounded first implementation task, dependencies, evidence and stop conditions |

Owner reading order: project definition → readiness → UI milestones. Implementer: all six documents and the existing application rules.

## What can start

Planning is complete only after the review findings are resolved or explicitly deferred. The first proposed build is E0/E1: freeze contracts and demonstrate the same UI in a React host and plain HTML iframe host, using synthetic data. Prove embedding before building an evaluation runner.

The existing Python application and `wai` continue under their current rules until a separately reviewed cutover. No client capabilities, execution permissions, earlier increment acceptance or provider approvals change merely because this plan exists. No paid model runs are part of this documentation task.

The new user direction is authoritative for the requested product stack and integration goal. The details below are recommendations to review, not a claim that the owner has accepted every implementation decision.
