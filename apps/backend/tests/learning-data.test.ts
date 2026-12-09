import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { courseService } from "../src/modules/courses/service.js";

const enabled = process.env.EDUSPHERE_PHASE3_TEST === "1";
const suite = enabled ? describe : describe.skip;

suite("Learning data constraints", () => {
  let db: PrismaClient;
  let service: ReturnType<typeof courseService>;
  let a: string, b: string, author: string, learner: string, outsider: string;
  let course: string, otherCourse: string, topic: string, lesson: string, enrollment: string;

  beforeAll(async () => {
    const url = process.env.DATABASE_URL;
    if (!url || !/^edusphere_p3_[a-f0-9]{12}$/.test(new URL(url).pathname.slice(1))) {
      throw new Error("An isolated Phase 3 database is required");
    }
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    service = courseService(db);
    a = (await db.organization.create({ data: { name: "Tenant A", slug: "tenant-a" } })).id;
    b = (await db.organization.create({ data: { name: "Tenant B", slug: "tenant-b" } })).id;
    author = (await db.user.create({ data: { organizationId: a, email: "author@example.test", name: "Author", role: "AUTHOR" } })).id;
    learner = (await db.user.create({ data: { organizationId: a, email: "learner@example.test", name: "Learner" } })).id;
    outsider = (await db.user.create({ data: { organizationId: b, email: "other@example.test", name: "Other", role: "AUTHOR" } })).id;
    course = (await service.createCourse({ id: author, organizationId: a }, { title: "Python Basics", slug: "python-basics" })).id;
    otherCourse = (await service.createCourse({ id: outsider, organizationId: b }, { title: "Other Course", slug: "other-course" })).id;
    topic = (await service.addTopic({ id: author, organizationId: a }, course, { title: "Introduction", position: 1 })).id;
    lesson = (await service.addLesson({ id: author, organizationId: a }, course, topic, { title: "Variables", position: 1 })).id;
    enrollment = (await db.enrollment.create({ data: { organizationId: a, courseId: course, learnerId: learner } })).id;
  }, 30000);

  afterAll(async () => { await db?.$disconnect(); });

  it("creates an ordered course hierarchy", async () => {
    const result = await db.course.findUnique({ where: { id: course }, include: { topics: { include: { lessons: true } } } });
    expect(result?.topics[0].lessons[0].id).toBe(lesson);
  });

  it("rejects malformed course input", async () => {
    await expect(service.createCourse({ id: author, organizationId: a }, { title: "x", slug: "INVALID!" })).rejects.toMatchObject({ name: "ZodError" });
  });

  it("rejects a learner authoring a course", async () => {
    await expect(service.createCourse({ id: learner, organizationId: a }, { title: "Forbidden", slug: "forbidden" })).rejects.toMatchObject({ status: 403 });
  });

  it("rejects an author from another tenant", async () => {
    await expect(service.addTopic({ id: outsider, organizationId: b }, course, { title: "Forbidden", position: 2 })).rejects.toMatchObject({ status: 404 });
  });

  it("rejects a spoofed organization", async () => {
    await expect(service.createCourse({ id: outsider, organizationId: a }, { title: "Forbidden", slug: "forbidden" })).rejects.toMatchObject({ status: 403 });
  });

  it("rejects duplicate enrollment", async () => {
    await expect(db.enrollment.create({ data: { organizationId: a, courseId: course, learnerId: learner } })).rejects.toMatchObject({ code: "P2002" });
  });

  it("rejects enrollment in another tenant", async () => {
    await expect(db.enrollment.create({ data: { organizationId: a, courseId: otherCourse, learnerId: learner } })).rejects.toMatchObject({ code: "P2003" });
  });

  it("rejects mismatched course and topic", async () => {
    await expect(db.lesson.create({ data: { courseId: otherCourse, topicId: topic, title: "Wrong course", position: 2 } })).rejects.toMatchObject({ code: "P2003" });
  });

  it("rejects duplicate progress records", async () => {
    await db.lessonProgress.create({ data: { courseId: course, enrollmentId: enrollment, lessonId: lesson } });
    await expect(db.lessonProgress.create({ data: { courseId: course, enrollmentId: enrollment, lessonId: lesson } })).rejects.toMatchObject({ code: "P2002" });
  });

  it("rejects a direct self prerequisite", async () => {
    await expect(db.lessonPrerequisite.create({ data: { courseId: course, lessonId: lesson, prerequisiteId: lesson } })).rejects.toThrow();
  });

  it("rejects an invalid assessment policy", async () => {
    const assessment = await db.assessment.create({ data: { courseId: course, title: "Quiz" } });
    await expect(db.assessmentVersion.create({ data: { courseId: course, assessmentId: assessment.id, version: 1, maxAttempts: 0 } })).rejects.toThrow();
  });

  it("excludes draft courses from the catalog", async () => {
    expect(await service.listCatalog(a)).toEqual([]);
  });
});
