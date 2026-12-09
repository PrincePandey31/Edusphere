# Phase 7 - Grading utilities and analytics

The Python service calculates deterministic MCQ scores using the same floor-to-two-decimal policy as Phase 6. Rubric aggregation uses a fixed 70% passing threshold. CSV processing validates a maximum of 1,000 email/name rows and returns accepted rows and validation errors; it does not create users. Certificate preparation is a preview only, never issuance.

## Running locally

Run `scripts/phase7/start-analytics.ps1` from PowerShell after installing the Python requirements. Run the Express backend as before. The installer creates a shared internal service token in the ignored backend .env file. Do not expose the Python port publicly. All /v1 Python endpoints require the token. Health routes are public and liveness-only.

## Course reporting

GET /api/v1/courses/:courseId/analytics requires an active authenticated admin, or the owning instructor/author. Express queries the organization-scoped records in a repeatable-read transaction and sends enrollment IDs, counts, mean graded-attempt score, and inactivity days to Python. No email, names, answers, or answer keys are transferred. A report includes all active/completed enrollments up to 1,000; larger cohorts return 409. Python failure returns 503 without affecting learning workflows. Reports are read-only, not persisted. Mean assessment score is the mean of learners' individual averages over graded attempts; ungraded learners are omitted. Completion rate uses enrollment status (not lesson progress alone). Risk flags apply only to active enrollments: progress below 50% and inactivity of at least seven days, or mean assessment score below 50%. These indicators are heuristics, not predictions or judgments about learners. Activity is estimated from enrollment, completed lessons, graded submissions of attempts, and assignment submissions, not video viewing.

## Verification

From services/learning-analytics run `python -m pytest -v` and from the same folder run `python -m app.benchmark` for a synthetic benchmark. Use Swagger at localhost:8100/docs with an internal-token header for manual testing. Capture actual local results; never log the token. Confirm the Express endpoint rejects learners and cross-tenant IDs and returns 503 when Python stops.

## Limitations

Phase 6 remains authoritative for official grading and certificate issuance; Python grading functions are independent deterministic utilities, not a second writer. CSV import persistence, individual learner dashboard API, PDF creation, large-cohort pagination, production monitoring and AI knowledge ingestion are deferred. No real personal records are required for assessment.
