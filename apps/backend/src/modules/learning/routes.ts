import type { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { learningService } from "./service.js";

export function registerLearningRoutes(router: Router, db: PrismaClient) {
  const learning = learningService(db);
  router.post("/courses/:courseId/publish", async (req, res) => {
    res.json({ success: true, data: await learning.publish(res.locals.actor, req.params.courseId, req.body) });
  });
  router.post("/courses/:courseId/lessons/:lessonId/prerequisites", async (req, res) => {
    res.status(201).json({ success: true, data: await learning.addPrerequisite(res.locals.actor, req.params.courseId, req.params.lessonId, req.body) });
  });
  router.post("/courses/:courseId/enroll", async (req, res) => {
    res.json({ success: true, data: await learning.enroll(res.locals.actor, req.params.courseId, req.body) });
  });
  router.get("/enrollments", async (req, res) => {
    const page = z.coerce.number().int().min(1).max(10000).parse(req.query.page ?? 1);
    res.json({ success: true, data: await learning.list(res.locals.actor, page) });
  });
  router.get("/enrollments/:enrollmentId/progress", async (req, res) => {
    res.json({ success: true, data: await learning.progress(res.locals.actor, req.params.enrollmentId) });
  });
  router.get("/enrollments/:enrollmentId/lessons/:lessonId", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data: await learning.lesson(res.locals.actor, req.params.enrollmentId, req.params.lessonId) });
  });
  router.post("/enrollments/:enrollmentId/lessons/:lessonId/complete", async (req, res) => {
    res.json({ success: true, data: await learning.complete(res.locals.actor, req.params.enrollmentId, req.params.lessonId, req.body) });
  });
}
