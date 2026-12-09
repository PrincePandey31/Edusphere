CREATE TABLE "study_plan_runs" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "enrollmentId" TEXT NOT NULL REFERENCES "enrollments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "requestKey" TEXT NOT NULL,
  "minutes" INTEGER NOT NULL CHECK ("minutes" BETWEEN 10 AND 120),
  "state" TEXT NOT NULL DEFAULT 'CREATED' CHECK ("state" IN ('CREATED','AWAITING_APPROVAL','APPROVED','REJECTED','NO_WORK','STALE')),
  "proposal" JSONB,
  "approvedBy" TEXT,
  "decidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CHECK (("state" = 'APPROVED' AND "approvedBy" IS NOT NULL AND "approvedBy" = "userId" AND "decidedAt" IS NOT NULL AND "proposal" IS NOT NULL) OR ("state" <> 'APPROVED' AND "approvedBy" IS NULL))
);
CREATE UNIQUE INDEX "study_plan_request_key" ON "study_plan_runs"("enrollmentId","userId","requestKey");
CREATE INDEX "study_plan_scope_idx" ON "study_plan_runs"("organizationId","userId","enrollmentId","createdAt");
