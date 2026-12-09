
-- Domain constraints not expressible in Prisma schema.
ALTER TABLE "topics" ADD CONSTRAINT "topics_position_positive" CHECK ("position" > 0);
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_position_positive" CHECK ("position" > 0);
ALTER TABLE "lesson_prerequisites" ADD CONSTRAINT "prerequisite_not_self" CHECK ("lessonId" <> "prerequisiteId");
ALTER TABLE "assessment_versions" ADD CONSTRAINT "assessment_version_bounds" CHECK ("version" > 0 AND "maxAttempts" > 0 AND "passPercent" BETWEEN 0 AND 100);
ALTER TABLE "questions" ADD CONSTRAINT "question_bounds" CHECK ("position" > 0 AND "points" > 0);
ALTER TABLE "attempts" ADD CONSTRAINT "attempt_bounds" CHECK ("number" > 0 AND ("score" IS NULL OR "score" >= 0));
ALTER TABLE "rubric_criteria" ADD CONSTRAINT "rubric_max_positive" CHECK ("maxPoints" > 0);
ALTER TABLE "rubric_scores" ADD CONSTRAINT "rubric_score_nonnegative" CHECK ("points" >= 0);
