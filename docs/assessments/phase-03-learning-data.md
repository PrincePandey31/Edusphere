# Phase 3 - Learning data model

PostgreSQL stores organizations, users, course hierarchy, prerequisites, enrollments, progress, assessment versions, questions, attempts, assignments, rubric scores and certificates. Prisma is the typed access layer. Organization membership is represented by one role per user for this initial implementation.

Composite foreign keys enforce organization and course consistency for ownership, enrollment, progress, attempts, submissions and prerequisites. Unique keys prevent duplicate enrollments, lesson completion rows, attempt numbers, repeated request keys and certificate records. Additional SQL checks enforce basic numeric limits and reject direct self-prerequisites. Restrictive deletion preserves dependent records.

The internal course service validates input, checks current actor role and organization, and allows authors to edit only their own draft courses (administrators can edit tenant drafts). It does not expose HTTP routes. A future authenticated adapter must derive actor identity and organization from the validated session, never the request body. Catalog reads must receive the authenticated tenant scope.

## Local setup

Start Phase 2 containers, apply migrations with `npm run db:deploy -w apps/backend`, generate with `npm run db:generate -w apps/backend`, then build with `npm run build -w apps/backend`.

Run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/phase3/test-isolated.ps1` from the repository root to create a temporary database, apply migrations, run the learning data integration suite, and remove the temporary database.

## Limitations and follow-up

User passwords are nullable until authentication is implemented. No public write endpoints, publication workflow, assessment-version immutability, prerequisite cycle detection beyond direct self-reference, grading or certificate eligibility checks are implemented in this phase. Attempt limits and rubric upper bounds depend on future transactional business logic. Concurrent course publication/editing must be addressed before exposing the authoring API. AI document ingestion, pgvector tables and retrieval evaluation are deferred to the RAG phase. No test or deployment result is claimed until executed locally.
