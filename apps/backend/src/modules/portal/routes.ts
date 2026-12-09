import type { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { CourseAccessError } from "../courses/service.js";

export function registerPortalRoutes(router: Router, db: PrismaClient) {
  router.get("/courses/manage", async (req, res) => {
    const actor = res.locals.actor;
    if (!["ADMIN", "INSTRUCTOR", "AUTHOR", "ASSESSOR"].includes(actor.role)) throw new CourseAccessError(403, "Staff access required");
    const page = z.coerce.number().int().min(1).max(10000).parse(req.query.page ?? 1);
    const data = await db.course.findMany({ where: { organizationId: actor.organizationId, ...(["INSTRUCTOR", "AUTHOR"].includes(actor.role) ? { ownerId: actor.id } : {}), ...(actor.role === "ASSESSOR" ? { status: "PUBLISHED" as const } : {}) }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * 20, take: 20, select: { id: true, title: true, description: true, slug: true, status: true } });
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data });
  });
  router.get("/courses/:courseId/manage", async (req, res) => {
    const actor = res.locals.actor;
    const id = z.string().uuid().parse(req.params.courseId);
    if (!["ADMIN", "INSTRUCTOR", "AUTHOR", "ASSESSOR"].includes(actor.role)) throw new CourseAccessError(403, "Staff access required");
    const data = await db.course.findFirst({ where: { id, organizationId: actor.organizationId, ...(["INSTRUCTOR", "AUTHOR"].includes(actor.role) ? { ownerId: actor.id } : {}), ...(actor.role === "ASSESSOR" ? { status: "PUBLISHED" as const } : {}) }, select: { id: true, title: true, status: true, topics: { orderBy: { position: "asc" }, select: { id: true, title: true, position: true, lessons: { orderBy: { position: "asc" }, select: { id: true, title: true, position: true, required: true } } } }, assessments: { select: { id: true, title: true } }, assignments: { select: { id: true, title: true, instructions: true, criteria: true } } } });
    if (!data) throw new CourseAccessError(404, "Resource not found");
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data });
  });
  router.get("/enrollments/:enrollmentId/attempts", async (req, res) => {
    const actor = res.locals.actor;
    const id = z.string().uuid().parse(req.params.enrollmentId);
    if (actor.role !== "LEARNER") throw new CourseAccessError(403, "Learner access required");
    const page = z.coerce.number().int().min(1).max(10000).parse(req.query.page ?? 1);
    const enrollment = await db.enrollment.findFirst({ where: { id, organizationId: actor.organizationId, learnerId: actor.id, status: { in: ["ACTIVE", "COMPLETED"] }, course: { status: "PUBLISHED" } }, select: { id: true } });
    if (!enrollment) throw new CourseAccessError(404, "Resource not found");
    const data = await db.attempt.findMany({ where: { enrollmentId: id }, orderBy: [{ startedAt: "desc" }, { id: "asc" }], skip: (page - 1) * 20, take: 20, select: { id: true, status: true, number: true, score: true, version: { select: { assessment: { select: { title: true } } } } } });
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data });
  });
}
