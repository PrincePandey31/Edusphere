# Phase 8 - Frontend Portal

The frontend uses Next.js App Router, TypeScript, React, Tailwind CSS and TanStack Query. Forms use native constraints and Zod for login validation. The UI calls the existing Express API; PostgreSQL remains the source of truth.

## Run locally

From the root, run `npm install`, start PostgreSQL and Redis with `docker compose -f infra/compose.yml up -d --wait`, run `npm run dev -w apps/backend`, and start the analytics service with `scripts/phase7/start-analytics.ps1`. In another terminal run `npm run dev -w apps/frontend`. Open http://localhost:3100. Configure `NEXT_PUBLIC_API_URL` in the frontend .env.local and `FRONTEND_URL` in the backend .env. Use Phase 4 synthetic demo users only.

## Features

- Learner: browse published courses, enroll, open available lessons, mark complete, submit exams and text assignments, resume an attempt, review feedback and request a certificate.
- Author/instructor/admin: list authorized courses, create drafts, topics, lessons, prerequisites, assessments and assignments, publish, view cohort reports.
- Assessor/instructor/admin: select authorized courses and assignments, review submissions and finalize rubric grades.
- Staff management and learner attempt history routes only return scoped records and do not return answer keys.

## Security and limitations

Tokens are in memory and not persisted in browser storage. Reloading the page requires login. Refresh is serialized within the page; logout requests revocation and clears local state. All critical decisions are validated by the API. UI role checks are for navigation, not authorization. Registration is disabled unless the backend explicitly enables it. No real data or production credentials are needed.

Lesson content is text-only; assignment upload, video playback, downloadable certificates, full editing/version management, account administration, AI assistant and Playwright E2E coverage are deferred. Course and rubric forms support up to ten questions/criteria per creation. The backend remains responsible for validation. No analytics values are fabricated when the service is unavailable.

## Verification

Run `npm run typecheck -w apps/frontend`, `npm run test -w apps/frontend`, `npm run build -w apps/frontend`, `npm run build -w apps/backend` and `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/phase8/test-isolated.ps1`. Verify role switching by signing out and back in. Test invalid credentials, denied learner access, a locked lesson, grading and analytics outage. Capture real results and screenshots under docs/evidence/phase08. Do not commit secrets or tokens.
