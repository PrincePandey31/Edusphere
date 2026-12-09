import type { Router } from "express";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { z } from "zod";
import { CourseAccessError } from "../courses/service.js";

const percent = z.number().min(0).max(100);
const report = z.object({ enrollmentCount: z.number().int().nonnegative(), completedCount: z.number().int().nonnegative(), completionRate: percent, averageProgress: percent, averageAssessmentScore: percent.nullable(), atRiskCount: z.number().int().nonnegative(), learners: z.array(z.object({ enrollmentId: z.string(), progress: percent, averageScore: percent.nullable(), status: z.enum(["ACTIVE", "COMPLETED"]), atRisk: z.boolean(), reasons: z.array(z.enum(["LOW_PROGRESS_AND_INACTIVITY", "LOW_ASSESSMENT_SCORE"])) })).max(1000) });

export function registerAnalyticsRoutes(router: Router, db: PrismaClient) {
  router.get("/courses/:courseId/analytics", async (req, res) => {
    const courseId = z.string().uuid().parse(req.params.courseId);
    const actor = res.locals.actor;
    if (!["ADMIN", "INSTRUCTOR", "AUTHOR"].includes(actor.role)) throw new CourseAccessError(403, "Reporting access required");
    const data = await db.$transaction(async tx => {
      const course = await tx.course.findFirst({ where: { id: courseId, organizationId: actor.organizationId, ...(actor.role === "ADMIN" ? {} : { ownerId: actor.id }) }, select: { id: true } });
      if (!course) throw new CourseAccessError(404, "Resource not found");
      const requiredLessons = await tx.lesson.count({ where: { courseId, required: true } });
      const enrollments = await tx.enrollment.findMany({ where: { courseId, organizationId: actor.organizationId, status: { in: ["ACTIVE", "COMPLETED"] } }, take: 1001, orderBy: { id: "asc" }, select: { id: true, status: true, enrolledAt: true } });
      if (enrollments.length > 1000) throw new CourseAccessError(409, "Cohort exceeds report limit");
      const ids = enrollments.map(e => e.id);
      const counts = await tx.lessonProgress.groupBy({ by: ["enrollmentId"], where: { courseId, enrollmentId: { in: ids }, completedAt: { not: null }, lesson: { required: true } }, _count: { _all: true } });
      const activity = await tx.lessonProgress.groupBy({ by: ["enrollmentId"], where: { courseId, enrollmentId: { in: ids } }, _max: { completedAt: true } });
      const scores = await tx.attempt.groupBy({ by: ["enrollmentId"], where: { courseId, enrollmentId: { in: ids }, status: "GRADED" }, _avg: { score: true }, _max: { submittedAt: true } });
      const submissions = await tx.submission.groupBy({ by: ["enrollmentId"], where: { courseId, enrollmentId: { in: ids } }, _max: { submittedAt: true } });
      const countMap = new Map(counts.map(c => [c.enrollmentId, c._count._all]));
      const activityMap = new Map(activity.map(a => [a.enrollmentId, a._max.completedAt]));
      const scoreMap = new Map(scores.map(s => [s.enrollmentId, s]));
      const submissionMap = new Map(submissions.map(s => [s.enrollmentId, s._max.submittedAt]));
      const now = Date.now();
      return { learners: enrollments.map(e => {
        const score = scoreMap.get(e.id);
        const last = Math.max(e.enrolledAt.getTime(), activityMap.get(e.id)?.getTime() ?? 0, score?._max.submittedAt?.getTime() ?? 0, submissionMap.get(e.id)?.getTime() ?? 0);
        return { enrollmentId: e.id, status: e.status, requiredLessons, completedRequired: countMap.get(e.id) ?? 0, averageScore: score?._avg.score == null ? null : Number(score._avg.score), daysSinceActivity: Math.max(0, Math.floor((now - last) / 86400000)) };
      }) };
    }, { isolationLevel: "RepeatableRead" });
    const token = process.env.ANALYTICS_INTERNAL_TOKEN;
    if (!token) throw new CourseAccessError(503, "Analytics service not configured");
    let result: z.infer<typeof report>;
    try {
      const url = new URL("/v1/analytics/cohort", process.env.ANALYTICS_SERVICE_URL ?? "http://127.0.0.1:8100");
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-Internal-Token": token }, body: JSON.stringify(data), signal: AbortSignal.timeout(4000), redirect: "error" });
      if (!response.ok) throw new Error("Analytics request failed");
      result = report.parse(await response.json());
      if (result.learners.length !== data.learners.length || new Set(result.learners.map(r => r.enrollmentId)).size !== data.learners.length || result.learners.some(r => !data.learners.some(e => e.enrollmentId === r.enrollmentId))) throw new Error("Invalid cohort response");
    } catch { throw new CourseAccessError(503, "Analytics service unavailable"); }
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data: { courseId, ...result } });
  });
}
