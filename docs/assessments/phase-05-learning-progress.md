# Phase 5 - Enrollment and Lesson Progress

The learning module handles course publication, enrollment, lesson access and completion. It reuses the Phase 3 schema and Phase 4 authentication router.

## Design

Only a course owner with an authoring role or a same-organization administrator may publish or add prerequisites. Prerequisites must refer to earlier lessons in topic/lesson order. Published course hierarchy is immutable through the current authoring API. Authoring and publication use the same PostgreSQL course row lock inside transactions. Enrollment is serialized on the course row; completion is serialized on the enrollment row. Existing unique constraints prevent duplicate records.

Learners can read and complete only lessons in their own active or completed enrollments for published courses. All earlier required lessons and explicit prerequisites must be completed. Optional lessons may be skipped unless required as a prerequisite. Progress measures completed required lessons only. Lesson completion is a learner acknowledgement, not proof of video viewing or mastery. No certificate is issued and enrollment remains active until the assessment engine validates eligibility in Phase 6.

## API (all require Bearer access token)

- POST /api/v1/courses/:courseId/publish (empty body)
- POST /api/v1/courses/:courseId/lessons/:lessonId/prerequisites (`prerequisiteId`)
- POST /api/v1/courses/:courseId/enroll (empty body)
- GET /api/v1/enrollments?page=1
- GET /api/v1/enrollments/:enrollmentId/progress
- GET /api/v1/enrollments/:enrollmentId/lessons/:lessonId
- POST /api/v1/enrollments/:enrollmentId/lessons/:lessonId/complete (empty body)

Enrollment and completion return 200 for repeated successful requests. Prerequisite creation returns 201. Locked lesson access returns 403; cross-tenant or unrelated enrollment access returns 404. Invalid bodies return 400, conflicting state returns 409. Lesson content is not included in progress metadata. Video access is deferred to the integration phase.

## Verification

Run `npm run build -w apps/backend` and `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/phase5/test-isolated.ps1` from the repository root. The isolated suite applies existing migrations to a temporary database and verifies authorization, publication, prerequisites, duplicate enrollment, progress and certificate boundaries. Record actual output in docs/evidence/phase05. No schema migration or new package is required.

## Limitations

Free enrollment only; paid enrollment is deferred. No course editing after publication, content versioning or cancellation API yet. The current progress endpoint returns the entire course outline, intended for small demo courses. Future large courses need pagination or bounded course sizes. Real video access, grading, assessment eligibility, AI and certificate issuance remain outside this phase.
