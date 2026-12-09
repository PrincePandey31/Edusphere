import type { Router } from "express";
import { randomUUID } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { CourseAccessError } from "../courses/service.js";
import { learningService } from "../learning/service.js";

const uuid = z.string().uuid();
const questionInput = z.object({ question: z.string().trim().min(3).max(500) }).strict();
const vector = z.array(z.number().finite().min(-1).max(1)).length(128);
const source = z.object({ id: z.string().regex(/^[a-f0-9]{64}$/), lessonId: uuid, title: z.string().max(200), text: z.string().min(1).max(900) });
const indexResult = z.object({ version: z.literal("hash-128-v1"), query: vector, chunks: z.array(source.extend({ embedding: vector })).max(510) });
const answerResult = z.object({ answer: z.string().max(900), sourceIds: z.array(z.string()).max(1), provider: z.enum(["mock", "openai-compatible"]), fallback: z.boolean(), promptVersion: z.literal("learning-assistant-v1") });
const unavailable = () => new CourseAccessError(503, "Learning assistant unavailable. You can continue your lessons normally.");

async function internal(path: string, body: unknown, timeout: number) {
  const token = process.env.ANALYTICS_INTERNAL_TOKEN;
  if (!token) throw unavailable();
  try {
    const response = await fetch(new URL(`/v1/ai/${path}`, process.env.ANALYTICS_SERVICE_URL ?? "http://127.0.0.1:8100"), {
      method: "POST", headers: { "Content-Type": "application/json", "X-Internal-Token": token }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout), redirect: "error"
    });
    if (!response.ok) throw new Error("Internal request failed");
    return await response.json() as unknown;
  } catch { throw unavailable(); }
}

export function registerAiRoutes(router: Router, db: PrismaClient) {
  const learning = learningService(db);
  const limiter = rateLimit({ windowMs: 60000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false, message: { success: false, message: "Assistant request limit reached" } });
  router.post("/enrollments/:enrollmentId/assistant", limiter, async (req, res) => {
    const enrollmentId = uuid.parse(req.params.enrollmentId);
    const { question } = questionInput.parse(req.body);
    const actor = res.locals.actor as { id: string; organizationId: string };
    const started = Date.now();
    const requestId = randomUUID();
    const progress = await learning.progress(actor, enrollmentId);
    if (process.env.AI_ENABLED !== "true") throw new CourseAccessError(503, "Learning assistant is disabled");
    const provider = process.env.AI_PROVIDER === "openai-compatible" ? "openai-compatible" : "mock";
    let outcome = "error";
    let actualProvider: string = provider;
    try {
      const allowed = progress.lessons.filter(l => l.unlocked).map(l => l.id).slice(0, 30);
      const records = await db.lesson.findMany({ where: { courseId: progress.courseId, id: { in: allowed }, topic: { course: { organizationId: actor.organizationId, status: "PUBLISHED" } } }, select: { id: true, title: true, content: true } });
      const documents = records.map(l => ({ lessonId: l.id, title: l.title.slice(0,200), content: l.content.slice(0,12000) }));
      const index = indexResult.parse(await internal("index", { question, documents }, 4000));
      const byLesson = new Map(documents.map(d => [d.lessonId,d]));
      if (new Set(index.chunks.map(c => c.id)).size !== index.chunks.length || index.chunks.some(c => {
        const d = byLesson.get(c.lessonId);
        return !d || c.title !== d.title || !d.content.replace(/\s+/g," ").includes(c.text);
      })) throw unavailable();
      const selected = await db.$transaction(async tx => {
        const current = await tx.enrollment.findFirst({ where: { id: enrollmentId, learnerId: actor.id, organizationId: actor.organizationId, status: { in: ["ACTIVE","COMPLETED"] }, course: { status: "PUBLISHED" } }, select: { id:true } });
        if (!current) throw new CourseAccessError(404,"Learning resource not found");
        if (!index.chunks.length) return [] as {id:string}[];
        const batch = JSON.stringify(index.chunks.map(c => ({ id:c.id, lessonId:c.lessonId, embedding:JSON.stringify(c.embedding) })));
        await tx.$executeRaw`INSERT INTO ai_chunks (id,"organizationId","courseId","lessonId",version,embedding)
          SELECT x.id, ${actor.organizationId}, ${progress.courseId}, x."lessonId", ${index.version}, x.embedding::vector
          FROM jsonb_to_recordset(${batch}::jsonb) AS x(id text,"lessonId" text,embedding text)
          ON CONFLICT (id) DO UPDATE SET embedding=EXCLUDED.embedding,"updatedAt"=CURRENT_TIMESTAMP
          WHERE ai_chunks."organizationId"=EXCLUDED."organizationId" AND ai_chunks."courseId"=EXCLUDED."courseId" AND ai_chunks."lessonId"=EXCLUDED."lessonId"`;
        const ids = JSON.stringify(index.chunks.map(c=>c.id));
        await tx.$executeRaw`DELETE FROM ai_chunks WHERE "organizationId"=${actor.organizationId} AND "courseId"=${progress.courseId} AND "lessonId" IN (SELECT jsonb_array_elements_text(${JSON.stringify(allowed)}::jsonb)) AND id NOT IN (SELECT jsonb_array_elements_text(${ids}::jsonb))`;
        const query = JSON.stringify(index.query);
        return tx.$queryRaw<{id:string}[]>`SELECT id FROM ai_chunks WHERE "organizationId"=${actor.organizationId} AND "courseId"=${progress.courseId} AND version=${index.version} AND id IN (SELECT jsonb_array_elements_text(${ids}::jsonb)) AND (embedding <=> ${query}::vector) < 0.8 ORDER BY embedding <=> ${query}::vector, id LIMIT 4`;
      });
      const sources = selected.flatMap(r => { const c=index.chunks.find(x=>x.id===r.id); return c ? [source.parse(c)] : []; });
      const result = answerResult.parse(await internal("answer", { question, sources, provider }, 6500));
      const citations = result.sourceIds.map(id => sources.find(s=>s.id===id));
      if (citations.some(s=>!s) || (citations.length && !citations.every(s=>s!.text.includes(result.answer))) || (!citations.length && result.answer!=="I could not find relevant evidence in your available lessons.")) throw unavailable();
      const rechecked = await learning.progress(actor,enrollmentId);
      if (citations.some(s=>!rechecked.lessons.some(l=>l.id===s!.lessonId && l.unlocked))) throw unavailable();
      outcome = result.fallback ? "fallback" : citations.length ? "grounded" : "no_evidence";
      actualProvider = result.provider;
      await db.aiRequest.create({data:{id:requestId,organizationId:actor.organizationId,userId:actor.id,enrollmentId,provider:actualProvider,promptVersion:"learning-assistant-v1",outcome,latencyMs:Date.now()-started}});
      res.setHeader("Cache-Control","no-store");
      res.json({ success:true,data:{ ...result, requestId, sources:citations } });
    } catch (error) {
      if (error instanceof CourseAccessError) throw error;
      throw unavailable();
    } finally {
      if (outcome === "error") try { await db.aiRequest.create({data:{id:requestId,organizationId:actor.organizationId,userId:actor.id,enrollmentId,provider:actualProvider,promptVersion:"learning-assistant-v1",outcome,latencyMs:Date.now()-started}}); }
      catch { req.log.warn({requestId},"AI metadata persistence failed"); }
    }
  });
  router.post("/enrollments/:enrollmentId/assistant/feedback",async(req,res)=>{
    const enrollmentId=uuid.parse(req.params.enrollmentId);
    const input=z.object({requestId:uuid,helpful:z.boolean()}).strict().parse(req.body);
    const actor=res.locals.actor;
    await learning.progress(actor,enrollmentId);
    const updated=await db.aiRequest.updateMany({where:{id:input.requestId,organizationId:actor.organizationId,userId:actor.id,enrollmentId},data:{feedback:input.helpful}});
    if (!updated.count) throw new CourseAccessError(404,"Assistant request not found");
    res.json({success:true,data:{saved:true}});
  });
}
