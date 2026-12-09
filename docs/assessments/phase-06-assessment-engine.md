# Phase 6 - Assessment and grading engine

This phase uses the learning schema from Phase 3 and the protected API router from Phases 4 and 5. No new packages or migrations are needed.

## Local setup

Start Docker Compose with `docker compose -f infra/compose.yml up -d --wait`. Run `npm run db:generate -w apps/backend`, then `npm run build -w apps/backend`. Run `scripts/phase6/test-isolated.ps1` from PowerShell; the script uses a separate temporary database and restores the original environment.

## Design

Course owners with author/instructor roles and administrators can create exams, additional immutable exam versions and assignment rubrics while a course is a draft. A published course uses the newest published assessment version. All course assessments and assignments count toward completion; courses without either can award a certificate after required lessons are completed. Learners must complete required lessons before starting an exam or submitting an assignment. Exam deadlines apply to start and submit. An attempt key is unique per enrollment; reusing it for the same exam returns the existing attempt. An in-progress attempt must be finished before another is started. Answers are validated and scored using weighted questions, with percentage truncated to two decimals to avoid rounding an otherwise failing score up to the pass threshold. Correct keys are never returned in learner APIs.

Assignments accept one text submission, with an identical retry returning the existing submission. Graders must provide exactly one integer score per rubric criterion, within its maximum. Administrators and assessors may grade inside their organization; instructors may grade courses they own. Finalized grades are immutable in this phase. A fixed 70% rubric threshold is used for all assignments. Feedback and rubric scores appear in the learner's assessment overview.

Enrollment row locks serialize attempt starts, submissions, assignment grading and certificate issuance. A certificate is issued in the same transaction as enrollment completion and is unique per enrollment. Repeated issuance returns the same record; a revoked certificate cannot be reissued. Only the enrolled learner can request or view it.

## API

All endpoints are under `/api/v1` and use bearer access tokens.

- POST `/courses/:courseId/assessments` - title, maxAttempts, passPercent, optional ISO deadline, questions (prompt, options map, correctKey, points)
- POST `/courses/:courseId/assessments/:assessmentId/versions` - same body without title
- POST `/courses/:courseId/assignments` - title, instructions, optional deadline, criteria (label, maxPoints)
- GET `/courses/:courseId/assignments/:assignmentId/submissions?page=1`
- POST `/courses/:courseId/assignments/:assignmentId/submissions/:submissionId/grade` - scores (criterionId, points), feedback
- GET `/enrollments/:enrollmentId/assessments` - assessment policies, assignments, feedback and eligibility
- POST `/enrollments/:enrollmentId/assessments/:assessmentId/attempts` - requestKey
- GET `/enrollments/:enrollmentId/attempts/:attemptId` - questions without answer keys for active attempts
- POST `/enrollments/:enrollmentId/attempts/:attemptId/submit` - answers map of question IDs to option keys
- POST `/enrollments/:enrollmentId/assignments/:assignmentId/submit` - content
- GET and POST `/enrollments/:enrollmentId/certificate` - POST empty body

## Testing and limitations

The integration suite covers twelve cases including invalid keys, version immutability, deadlines, eligibility, concurrent duplicate attempts, grading, peer access and certificate uniqueness. Capture actual test results rather than claiming expected tests pass. The suite requires Docker and the existing Prisma migration history. No live test evidence is bundled.

This phase uses MCQ and text assignments only. It does not implement timed proctoring, file uploads, resubmission, re-evaluation, post-publication version changes, certificate PDF generation, public verification or revocation administration. AI and Python grading utilities are later phases. Existing courses that were already published cannot be edited; create a new draft to demonstrate exams and assignments.
