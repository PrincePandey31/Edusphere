import { z } from "zod";
import type { PrismaClient, Prisma } from "../../generated/prisma/client.js";
import { CourseAccessError } from "../courses/service.js";

type Actor = { id: string; organizationId: string };
type Tx = Prisma.TransactionClient;
const missing = () => new CourseAccessError(404, "Learning resource not found");
const conflict = (message: string) => new CourseAccessError(409, message);
const id = z.string().uuid();
const prerequisiteInput = z.object({ prerequisiteId: id }).strict();
const empty = z.object({}).strict();

export function learningService(db: PrismaClient) {
  async function user(tx: Tx, actor: Actor) {
    const current = await tx.user.findFirst({ where: { id: actor.id, organizationId: actor.organizationId, active: true } });
    if (!current) throw new CourseAccessError(403, "Access denied");
    return current;
  }

  async function draft(tx: Tx, actor: Actor, courseId: string) {
    const current = await user(tx, actor);
    if (!["ADMIN", "AUTHOR", "INSTRUCTOR"].includes(current.role)) throw new CourseAccessError(403, "Author access required");
    await tx.$queryRaw`SELECT id FROM courses WHERE id = ${courseId} AND "organizationId" = ${actor.organizationId} FOR UPDATE`;
    const course = await tx.course.findFirst({ where: { id: courseId, organizationId: actor.organizationId, ...(current.role === "ADMIN" ? {} : { ownerId: current.id }) } });
    if (!course) throw missing();
    if (course.status !== "DRAFT") throw conflict("Course must be a draft");
    return course;
  }

  async function ordered(tx: Tx, courseId: string) {
    return tx.lesson.findMany({ where: { courseId }, orderBy: [{ topic: { position: "asc" } }, { position: "asc" }], select: { id: true, title: true, topicId: true, position: true, required: true, prerequisites: { select: { prerequisiteId: true } } } });
  }

  async function enrollment(tx: Tx, actor: Actor, enrollmentId: string, lock = false) {
    const current = await user(tx, actor);
    if (current.role !== "LEARNER") throw new CourseAccessError(403, "Learner access required");
    if (lock) await tx.$queryRaw`SELECT id FROM enrollments WHERE id = ${enrollmentId} AND "organizationId" = ${actor.organizationId} AND "learnerId" = ${actor.id} FOR UPDATE`;
    const record = await tx.enrollment.findFirst({ where: { id: enrollmentId, organizationId: actor.organizationId, learnerId: actor.id, status: { in: ["ACTIVE", "COMPLETED"] }, course: { status: "PUBLISHED" } } });
    if (!record) throw missing();
    return record;
  }

  async function state(tx: Tx, record: { id: string; courseId: string }) {
    const lessons = await ordered(tx, record.courseId);
    const progress = await tx.lessonProgress.findMany({ where: { enrollmentId: record.id, completedAt: { not: null } }, select: { lessonId: true } });
    const completed = new Set(progress.map(p => p.lessonId));
    let previousRequiredDone = true;
    const items = lessons.map(lesson => {
      const done = completed.has(lesson.id);
      const unlocked = previousRequiredDone && lesson.prerequisites.every(p => completed.has(p.prerequisiteId));
      if (lesson.required && !done) previousRequiredDone = false;
      return { ...lesson, completed: done, unlocked: done || unlocked };
    });
    const required = items.filter(l => l.required);
    const completedRequired = required.filter(l => l.completed).length;
    return { enrollmentId: record.id, courseId: record.courseId, requiredLessons: required.length, completedRequired, percent: required.length ? Math.round(completedRequired / required.length * 10000) / 100 : 0, contentComplete: required.length > 0 && completedRequired === required.length, lessons: items };
  }

  return {
    async publish(actor: Actor, courseId: string, input: unknown) {
      id.parse(courseId); empty.parse(input ?? {});
      return db.$transaction(async tx => {
        const course = await draft(tx, actor, courseId);
        const lessons = await ordered(tx, course.id);
        if (!lessons.some(l => l.required)) throw conflict("At least one required lesson is needed");
        const positions = new Map(lessons.map((l, i) => [l.id, i]));
        for (const lesson of lessons) for (const p of lesson.prerequisites) {
          if ((positions.get(p.prerequisiteId) ?? Infinity) >= positions.get(lesson.id)!) throw conflict("Prerequisites must precede their dependent lesson");
        }
        return tx.course.update({ where: { id: course.id }, data: { status: "PUBLISHED" } });
      });
    },
    async addPrerequisite(actor: Actor, courseId: string, lessonId: string, input: unknown) {
      id.parse(courseId); id.parse(lessonId);
      const { prerequisiteId } = prerequisiteInput.parse(input);
      return db.$transaction(async tx => {
        await draft(tx, actor, courseId);
        const lessons = await ordered(tx, courseId);
        const target = lessons.findIndex(l => l.id === lessonId);
        const prerequisite = lessons.findIndex(l => l.id === prerequisiteId);
        if (target < 0 || prerequisite < 0) throw missing();
        if (prerequisite >= target) throw conflict("Prerequisite must precede lesson");
        return tx.lessonPrerequisite.upsert({ where: { lessonId_prerequisiteId: { lessonId, prerequisiteId } }, create: { courseId, lessonId, prerequisiteId }, update: {} });
      });
    },
    async enroll(actor: Actor, courseId: string, input: unknown) {
      id.parse(courseId); empty.parse(input ?? {});
      return db.$transaction(async tx => {
        const current = await user(tx, actor);
        if (current.role !== "LEARNER") throw new CourseAccessError(403, "Learner access required");
        await tx.$queryRaw`SELECT id FROM courses WHERE id = ${courseId} AND "organizationId" = ${actor.organizationId} FOR UPDATE`;
        const course = await tx.course.findFirst({ where: { id: courseId, organizationId: actor.organizationId, status: "PUBLISHED" } });
        if (!course) throw missing();
        const existing = await tx.enrollment.findUnique({ where: { courseId_learnerId: { courseId, learnerId: actor.id } } });
        if (existing?.status === "CANCELLED") throw conflict("Enrollment cancelled");
        if (existing) return existing;
        if (await tx.coursePaymentPolicy.findUnique({ where: { courseId } })) throw conflict("Sandbox payment required");
        const record = await tx.enrollment.create({ data: { courseId, learnerId: actor.id, organizationId: actor.organizationId } });
        await tx.integrationNotice.create({ data: { enrollmentId: record.id } });
        return record;
      });
    },
    async list(actor: Actor, page: number) {
      return db.$transaction(async tx => {
        if ((await user(tx, actor)).role !== "LEARNER") throw new CourseAccessError(403, "Learner access required");
        return tx.enrollment.findMany({ where: { organizationId: actor.organizationId, learnerId: actor.id }, include: { course: { select: { id: true, title: true, slug: true, status: true } } }, orderBy: [{ enrolledAt: "desc" }, { id: "asc" }], skip: (page - 1) * 20, take: 20 });
      });
    },
    async progress(actor: Actor, enrollmentId: string) {
      id.parse(enrollmentId);
      return db.$transaction(async tx => state(tx, await enrollment(tx, actor, enrollmentId)), { isolationLevel: "RepeatableRead" });
    },
    async lesson(actor: Actor, enrollmentId: string, lessonId: string) {
      id.parse(enrollmentId); id.parse(lessonId);
      return db.$transaction(async tx => {
        const record = await enrollment(tx, actor, enrollmentId);
        const item = (await state(tx, record)).lessons.find(l => l.id === lessonId);
        if (!item) throw missing();
        if (!item.unlocked) throw new CourseAccessError(403, "Lesson is locked");
        return tx.lesson.findFirstOrThrow({ where: { id: lessonId, courseId: record.courseId }, select: { id: true, title: true, content: true, required: true } });
      }, { isolationLevel: "RepeatableRead" });
    },
    async complete(actor: Actor, enrollmentId: string, lessonId: string, input: unknown) {
      id.parse(enrollmentId); id.parse(lessonId); empty.parse(input ?? {});
      return db.$transaction(async tx => {
        const record = await enrollment(tx, actor, enrollmentId, true);
        const item = (await state(tx, record)).lessons.find(l => l.id === lessonId);
        if (!item) throw missing();
        if (!item.unlocked) throw new CourseAccessError(403, "Lesson is locked");
        if (!item.completed) {
          if (record.status !== "ACTIVE") throw conflict("Enrollment is not active");
          await tx.lessonProgress.upsert({ where: { enrollmentId_lessonId: { enrollmentId, lessonId } }, create: { enrollmentId, lessonId, courseId: record.courseId, completedAt: new Date() }, update: { completedAt: new Date() } });
        }
        return state(tx, record);
      });
    }
  };
}
