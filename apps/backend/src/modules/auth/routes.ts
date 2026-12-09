import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z, ZodError } from "zod";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { authService, AuthError } from "./service.js";
import { courseService, CourseAccessError } from "../courses/service.js";

import { registerIntegrationRoutes } from "../integrations/routes.js";
import { registerAgentRoutes } from "../agent/routes.js";
import { registerAiRoutes } from "../ai/routes.js";
import { registerPortalRoutes } from "../portal/routes.js";
import { registerLearningRoutes } from "../learning/routes.js";
import { registerAnalyticsRoutes } from "../analytics/routes.js";
import { registerAssessmentRoutes } from "../assessments/routes.js";

export function createAuthRouter(db: PrismaClient, secret: string, registrationOrg = "") {
  const router = Router();
  const auth = authService(db, secret, registrationOrg);
  const courses = courseService(db);
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false, message: { success: false, message: "Too many authentication requests" } });
  router.use("/auth", (_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  router.post("/auth/register", limiter, async (req, res) => { res.status(201).json({ success: true, data: await auth.register(req.body) }); });
  router.post("/auth/login", limiter, async (req, res) => { res.json({ success: true, data: await auth.login(req.body) }); });
  router.post("/auth/refresh", limiter, async (req, res) => { res.json({ success: true, data: await auth.refresh(req.body) }); });
  router.use(["/auth/me", "/auth/logout", "/courses", "/enrollments"], async (req, res, next) => {
    const match = /^Bearer ([^\s]+)$/.exec(req.get("authorization") ?? "");
    if (!match) throw new AuthError(401, "Authentication required");
    res.locals.actor = await auth.authenticate(match[1]);
    next();
  });
  router.get("/auth/me", (_req, res) => { const { sessionId, ...user } = res.locals.actor; res.json({ success: true, data: user }); });
  router.post("/auth/logout", async (_req, res) => { const actor = res.locals.actor; await auth.logout(actor.sessionId, actor.id); res.status(204).end(); });
  router.get("/courses", async (req, res) => {
    const page = z.coerce.number().int().min(1).max(10000).parse(req.query.page ?? 1);
    res.json({ success: true, data: await courses.listCatalog(res.locals.actor.organizationId, page) });
  });
  router.post("/courses", async (req, res) => { res.status(201).json({ success: true, data: await courses.createCourse(res.locals.actor, req.body) }); });
  router.post("/courses/:courseId/topics", async (req, res) => { res.status(201).json({ success: true, data: await courses.addTopic(res.locals.actor, req.params.courseId, req.body) }); });
  router.post("/courses/:courseId/topics/:topicId/lessons", async (req, res) => { res.status(201).json({ success: true, data: await courses.addLesson(res.locals.actor, req.params.courseId, req.params.topicId, req.body) }); });
  registerPortalRoutes(router, db);
  registerAiRoutes(router, db);
  registerAgentRoutes(router, db);
  registerIntegrationRoutes(router, db);
  registerLearningRoutes(router, db);
  registerAssessmentRoutes(router, db);
  registerAnalyticsRoutes(router, db);
  router.use((err: unknown, _req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
    if (err instanceof AuthError || err instanceof CourseAccessError) { res.status(err.status).json({ success: false, message: err.message }); return; }
    if (err instanceof ZodError) { res.status(400).json({ success: false, message: "Invalid request" }); return; }
    if ((err as { code?: string })?.code === "P2002") { res.status(409).json({ success: false, message: "Record already exists" }); return; }
    next(err);
  });
  return router;
}
