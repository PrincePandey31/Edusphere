# Phase 11 - External integrations and background jobs

This phase adds local sandbox integrations. PostgreSQL remains the source of truth. No real funds, email, uploaded production documents or external account credentials are used.

## Setup

Install the phase, start Docker infrastructure, run `npm run db:deploy -w apps/backend` and `npm run db:generate -w apps/backend`. Set `SANDBOX_PAYMENTS_ENABLED=true` in the backend's local `.env` only for a sandbox demo. Keep `SANDBOX_PAYMENT_SECRET` private. Run `npm run dev -w apps/backend` and `scripts/phase11/start-worker.ps1` in separate terminals. Existing free enrollments continue working; new enrollments also create an outbox notice.

## API contracts

All paths start with `/api/v1`. Except the signed payment webhook, these routes use the existing JWT authentication and authorization middleware.

| Method | Path | Input/result |
| --- | --- | --- |
| POST | /courses/:courseId/payment-policy | amountPaise (100 to 1000000); draft owner or admin |
| GET | /courses/:courseId/payment-policy | sandbox price in INR paise |
| POST | /courses/:courseId/checkout | requestKey UUID; learner only; stable checkout per course and learner |
| POST | /integrations/sandbox/payment-webhook | signed canonical event; creates enrollment and outbox row |
| GET | /enrollments/:enrollmentId/notifications | mock delivery state for own enrollment |
| GET | /enrollments/:enrollmentId/lessons/:lessonId/video | mock metadata only; existing lesson unlock enforced |
| POST | /enrollments/:enrollmentId/calendar | start (ISO 8601), minutes (10-120); returns ICS file |
| POST | /enrollments/:enrollmentId/assignments/:assignmentId/attachment | filename, mime, base64; after text submission and before grading/deadline |
| GET | /courses/:courseId/assignments/:assignmentId/submissions/:submissionId/attachment | authorized private attachment download |

## Design

A priced course cannot be enrolled in via the free enrollment endpoint. Price changes use the draft course lock shared by publication and enrollment. Sandbox payment events use HMAC-SHA256 over `eventId.checkoutId.amountPaise.currency.status.timestamp`, a five-minute timestamp window and unique event IDs. The provider simulator is an operator-only local script, not a real provider. Webhook processing locks the checkout and creates the enrollment, notice and payment state atomically. A replay of the same valid event returns the existing enrollment.

A PostgreSQL outbox is polled by a BullMQ worker. Stable job IDs and guarded database transitions prevent duplicate mock delivery. Jobs use three attempts and exponential backoff. Stop all workers before starting `start-worker.ps1 -RetryFailed` to recover failed notices after clearing the injected failure. Redis failures do not roll back enrollment; the pending outbox can be published when Redis returns. The mock delivery is the database SENT state, not SMTP delivery. Existing enrollments are not backfilled.

Attachments are stored privately in a database-backed object-store sandbox. Limit is 512 KiB, PDF or TXT, and only one immutable attachment per text submission. Checks include canonical base64, filename allowlist, basic type signature and SHA-256. Files are served as downloads, not executed. This is not malware scanning. Assignment grading and file attachment creation use the same enrollment lock.

## Test and evidence

Run `npm run test -w apps/backend -- tests/integration-contracts.test.ts` and `scripts/phase11/test-isolated.ps1`. The isolated suite requires Docker PostgreSQL and applies all migrations in a temporary database. No development records are removed. Save actual outputs and screenshots, not anticipated results. To exercise the queue, start the worker with `MOCK_EMAIL_FAIL=true` in its process, create a new enrollment, wait for FAILED, stop the worker, remove that environment variable, restart with `-RetryFailed` and verify SENT.

## Limitations

The sandbox integrations are exposed through APIs and PowerShell, not new frontend panels. No S3 cloud object storage, real video playback, real payment provider, email delivery or external calendar sync is claimed. A downloadable ICS file is provided. Attachment inspection is basic and not production-grade. The local operator must restrict worker recovery to a single worker process. Webhook signing is a custom sandbox contract, not a third-party provider's signature protocol. Keep sandbox payments disabled in any public deployment unless explicitly demonstrating with synthetic accounts. The assessment's external MCP server remains deferred; Phase 10 tool contracts are unchanged.
