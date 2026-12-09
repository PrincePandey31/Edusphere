# Phase 10 - Study Plan Agent

The study plan workflow helps learners allocate 10–120 minutes to currently unlocked, unfinished lessons. It uses a deterministic TypeScript state machine, not a live LLM or LangGraph. No API key is needed. This is an equivalent bounded orchestration approach; the Phase 9 assistant remains separate.

## Workflow

CREATED -> AWAITING_APPROVAL -> APPROVED or REJECTED

CREATED -> NO_WORK when no lessons are available. A changed progress snapshot before approval moves the proposal to STALE. The learner can generate a fresh run. Each checkpoint is stored in PostgreSQL, so the learner can resume after page reloads. A proposal is a draft, not an approved plan. The approved plan is the same database record with a recorded actor and decision time.

The agent has exactly two fixed read-only tools: get_progress and list_available_lessons. Both consume a server-authorized progress snapshot from the Phase 5 learning service. No arbitrary tool calls, SQL, URLs, model-supplied arguments, or writes to learning records are allowed. The planner prioritizes required lessons, caps work at five steps, and allocates the requested budget. Time estimates are suggestions, not measured lesson durations.

## Setup

Install Phase 10 after Phase 9. Apply migrations with `npm run db:deploy -w apps/backend`, then generate Prisma with `npm run db:generate -w apps/backend`. Set `AI_ENABLED=true` in the backend .env. Optionally set `AGENT_ENABLED=false` to stop new planning and approvals; existing plans remain readable and rejectable. Run backend and frontend as usual. Open My learning, choose an enrollment, then Study plan.

## API

All paths below are relative to `/api/v1/enrollments/:enrollmentId/agent/runs`. JWT and active/completed enrollment authorization are required.

- GET `/`: latest 20 owned runs.
- POST `/`: strict body `{ "requestKey": "uuid", "minutes": 30 }`; persists a CREATED checkpoint. Repeated keys for the same enrollment and learner return the same run; differing budgets conflict.
- POST `/:runId/advance`: empty object; produces a validated proposal using the two fixed tools. Repeated calls return the existing state.
- POST `/:runId/decision`: strict body `{ "approve": true }` or false. Only an awaiting proposal may be decided. Identical decisions are idempotent. Conflicting decisions return 409. A changed snapshot produces STALE instead of approval.

Scope checks use authenticated user, organization and enrollment, not caller-provided actor fields. A compare-and-set update protects state transitions. The plan is advisory: it does not unlock lessons or change progress, grades or certificates. An approval records who approved and when; proposal and decision timestamps provide minimal audit evidence. It does not provide a separate append-only audit stream, external MCP server, external actions or model-selected tools. The recheck is a fresh snapshot, not an atomic lock on all progress changes; the approved plan may subsequently become outdated.

## Verification

Run `npm run test -w apps/backend -- tests/study-planner.test.ts` and `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase10\test-isolated.ps1`. The second script creates and drops an isolated PostgreSQL database. It exercises authentication, ownership, idempotency, approval, rejection, stale proposals and disabling the agent. Run backend build and frontend typecheck/build. Capture actual results and screenshots, not expected outcomes. No provider calls are involved; the external MCP adapter and live model-controlled orchestration remain future work.
