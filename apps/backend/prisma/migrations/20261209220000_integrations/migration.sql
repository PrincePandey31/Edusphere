CREATE TABLE "course_payment_policies" (
  "courseId" TEXT PRIMARY KEY REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "amountPaise" INTEGER NOT NULL CHECK ("amountPaise" BETWEEN 100 AND 1000000)
);
CREATE TABLE "sandbox_checkouts" (
  "id" TEXT PRIMARY KEY,
  "courseId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "learnerId" TEXT NOT NULL,
  "requestKey" TEXT NOT NULL,
  "amountPaise" INTEGER NOT NULL CHECK ("amountPaise" BETWEEN 100 AND 1000000),
  "state" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("state" IN ('PENDING','PAID')),
  "eventId" TEXT UNIQUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("organizationId","courseId") REFERENCES "courses"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY ("organizationId","learnerId") REFERENCES "users"("organizationId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
  UNIQUE ("courseId","learnerId"),
  CHECK (("state"='PAID') = ("eventId" IS NOT NULL))
);
CREATE INDEX "sandbox_checkouts_organizationId_learnerId_idx" ON "sandbox_checkouts"("organizationId","learnerId");
CREATE TABLE "integration_notices" (
  "id" TEXT PRIMARY KEY,
  "enrollmentId" TEXT NOT NULL UNIQUE REFERENCES "enrollments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "state" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("state" IN ('PENDING','SENT','FAILED')),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentAt" TIMESTAMP(3)
);
CREATE INDEX "integration_notices_state_createdAt_idx" ON "integration_notices"("state","createdAt");
CREATE TABLE "submission_attachments" (
  "id" TEXT PRIMARY KEY,
  "submissionId" TEXT NOT NULL UNIQUE REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "filename" TEXT NOT NULL,
  "mime" TEXT NOT NULL CHECK ("mime" IN ('text/plain','application/pdf')),
  "sha256" TEXT NOT NULL,
  "content" BYTEA NOT NULL CHECK (octet_length("content") BETWEEN 1 AND 524288),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
