CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE "ai_chunks" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "lessonId" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "embedding" vector(128) NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_chunks_courseId_lessonId_fkey" FOREIGN KEY ("courseId", "lessonId") REFERENCES "lessons"("courseId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ai_chunks_organizationId_courseId_lessonId_idx" ON "ai_chunks"("organizationId", "courseId", "lessonId");
CREATE TABLE "ai_requests" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "enrollmentId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "promptVersion" TEXT NOT NULL,
  "outcome" TEXT NOT NULL,
  "latencyMs" INTEGER NOT NULL,
  "feedback" BOOLEAN,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ai_requests_organizationId_userId_createdAt_idx" ON "ai_requests"("organizationId", "userId", "createdAt");
