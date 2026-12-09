# Phase 12 - Learning workflow regression and security testing

The assessment requires server-side enforcement of prerequisites, assessment attempts, grades and certificate eligibility. This phase adds five database-backed concurrency and integrity tests, nine deterministic Python evaluation cases and one Chromium browser workflow. It reuses the previous isolated suites rather than replacing their assertions.

## Running

Use Docker Compose from Phase 2 and regenerate the Prisma client. Start the Phase 9 Python service in mock mode for the AI retrieval integration suite. Run `scripts/phase12/test-isolated.ps1` and `scripts/phase12/run-regression.ps1` from the root. The latter writes a real exit-status summary to `docs/evidence/phase12/regression-summary.json`; the default backend suite may skip isolated tests, which are executed separately. A failing suite fails the aggregate gate.

Install `@playwright/test` in the frontend workspace and install Chromium. Run `npm exec -w apps/frontend -- playwright test` with the backend and frontend running locally, EDUSPHERE_E2E_LOCAL=1 and EDUSPHERE_DEMO_PASSWORD set. The browser test creates a unique synthetic published course, two lessons and an enrollment in the local demo database; these are retained for review. Never run it on production. No screenshots, traces or videos are captured automatically, to avoid recording credentials.

## Evaluation criteria

All six golden cases must select the exact expected source IDs (or abstain), every cited answer must be a substring of an expected source, and the mock provider and version must match. Three more tests verify fallback, unexpected tool fields and graceful degradation. Latency is measured for each golden case with pytest -s, not treated as a production SLA. Mock provider cost is zero external model calls. The earlier Phase 9/10 integration suites cover authorized retrieval and agent state transitions. Review source relevance, injection resistance and refusal behavior manually on adversarial inputs beyond the small fixture set. This does not certify broad semantic retrieval or live model security.

## Limits

No new migration or production feature is added. Existing API behavior is tested as implemented. The browser test is a narrow live smoke test, not comprehensive Playwright coverage. No claims about passing local database tests or browser tests are made until actual runs. Fix underlying failures, do not loosen authorization assertions. Existing Phase 11 setup must expect HTTP 201 for assignment creation. Preserve real execution evidence, not illustrative output.
