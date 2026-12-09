import type { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { assessmentService } from "./service.js";

export function registerAssessmentRoutes(router: Router, db: PrismaClient) {
  const service = assessmentService(db);
  router.post("/courses/:courseId/assessments", async (req, res) => {
    res.status(201).json({ success: true, data: await service.createAssessment(res.locals.actor, req.params.courseId, req.body) });
  });
  router.post("/courses/:courseId/assessments/:assessmentId/versions", async (req, res) => {
    res.status(201).json({ success: true, data: await service.addVersion(res.locals.actor, req.params.courseId, req.params.assessmentId, req.body) });
  });
  router.post("/courses/:courseId/assignments", async (req, res) => {
    res.status(201).json({ success: true, data: await service.createAssignment(res.locals.actor, req.params.courseId, req.body) });
  });
  router.get("/courses/:courseId/assignments/:assignmentId/submissions", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const page = z.coerce.number().int().min(1).max(10000).parse(req.query.page ?? 1);
    res.json({ success: true, data: await service.submissions(res.locals.actor, req.params.courseId, req.params.assignmentId, page) });
  });
  router.post("/courses/:courseId/assignments/:assignmentId/submissions/:submissionId/grade", async (req, res) => {
    res.json({ success: true, data: await service.grade(res.locals.actor, req.params.courseId, req.params.assignmentId, req.params.submissionId, req.body) });
  });
  router.get("/enrollments/:enrollmentId/assessments", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data: await service.list(res.locals.actor, req.params.enrollmentId) });
  });
  router.post("/enrollments/:enrollmentId/assessments/:assessmentId/attempts", async (req, res) => {
    res.json({ success: true, data: await service.start(res.locals.actor, req.params.enrollmentId, req.params.assessmentId, req.body) });
  });
  router.get("/enrollments/:enrollmentId/attempts/:attemptId", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data: await service.readAttempt(res.locals.actor, req.params.enrollmentId, req.params.attemptId) });
  });
  router.post("/enrollments/:enrollmentId/attempts/:attemptId/submit", async (req, res) => {
    res.json({ success: true, data: await service.submitAttempt(res.locals.actor, req.params.enrollmentId, req.params.attemptId, req.body) });
  });
  router.post("/enrollments/:enrollmentId/assignments/:assignmentId/submit", async (req, res) => {
    res.json({ success: true, data: await service.submitAssignment(res.locals.actor, req.params.enrollmentId, req.params.assignmentId, req.body) });
  });
  router.post("/enrollments/:enrollmentId/certificate", async (req, res) => {
    res.json({ success: true, data: await service.issue(res.locals.actor, req.params.enrollmentId, req.body) });
  });
  router.get("/enrollments/:enrollmentId/certificate", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data: await service.certificate(res.locals.actor, req.params.enrollmentId) });
  });
}
