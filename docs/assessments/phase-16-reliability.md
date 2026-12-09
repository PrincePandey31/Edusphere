# Phase 16 - Incident simulation and recovery

## Objective

This phase tests how EduSphere handles failures in the learning assistant, study agent and LMS business rules. I use temporary development databases and an in-process HTTP fixture instead of taking the live deployment offline. The tests use synthetic users and content. There are no calls to a paid model or real payment provider.

## Run the exercise

From the repository root, start the existing development infrastructure with `docker compose -f infra/compose.yml up -d --wait`. Keep the separate deployment stack running. Install dependencies and generate the Prisma client if needed. Run `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase16\incident-drill.ps1`. Add `-IncludeBackup` only when the deployment PostgreSQL service is healthy and a private backup location has sufficient disk space. That option dumps the deployed DB and verifies a separate temporary restore, not a destructive restore.

The runner writes actual results to `docs/evidence/phase16/incident-summary.json`. A failure must be investigated; no success is assumed. The new CI workflow runs the incident suite and Python evaluations independently. The existing quality workflow covers the other integration suites.

## Scenarios and expected results

| Scenario | Detection and containment | Recovery / invariant |
| --- | --- | --- |
| Analytics service returns HTTP 503 | Backend assistant returns safe 503; error audit event is written | Core progress remains readable; no new attempt, certificate or progress write |
| Retrieval returns locked lesson ID | Backend rejects untrusted result | No locked content returned; safe failure audited |
| AI and agent flags disabled | New runs and approvals blocked; pending approval stays pending | Re-enable flags; explicit authorized approval; duplicate request is idempotent |
| Analytics fixture recovered | Valid grounded answer with accessible lesson citation | Audit outcome grounded; latency recorded; learning state unchanged |
| External model returns 503 twice | Bounded retry and deterministic mock fallback | Recovered model returns validated quote; invalid quote discarded |
| Video and sandbox integration regression | Other tenant denied, repeated events deduplicated | Authorized mock video metadata works; no real payment |
| LMS capstone integrity | Forged progress, parallel attempt creation and conflicting answers | Existing isolated tests verify stored score, deduplicated submission/certificate |

## Root cause analysis for planned fault injection

The simulated root causes are an unavailable analytics dependency, a retrieval contract violation, and an upstream model outage or invalid response. These are controlled tests, not claims about real production incidents. The app separates the core learning services from AI, validates scope and returned evidence, and requires approval for study plans. The Python service limits retries and falls back to a deterministic model. The agent does not write grades or unlock content.

For a real incident, follow the runbook, identify affected request IDs and audit events, record observed impact and elapsed times, and add a specific regression test. The test logs include a synthetic request correlation ID (when supplied by the app), error audit count and recovery audit request ID/latency. HTTP correlation IDs and AI audit IDs are separate identifiers. Do not claim that they are automatically joined in production. Actual external uptime, full operational RTO/RPO and provider availability are not established by these fixtures.

## Evidence checklist

- Incident summary with real PASS/FAIL status and timestamps.
- Backend and Python test output; CI run link.
- Completed incident report based on an actual drill.
- Private backup checksum and temporary restore status, without sharing the dump.
- External HTTPS readiness and sign-in verification, with secrets hidden.
- Source commit, OpenAPI reference, AI prompt/tool versions and demo recording.
