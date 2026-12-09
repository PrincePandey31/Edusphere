import { z } from "zod";
import type { PrismaClient, Prisma } from "../../generated/prisma/client.js";

const courseInput = z.object({
  title: z.string().trim().min(3).max(160),
  slug: z.string().trim().min(3).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: z.string().trim().max(10000).default("")
}).strict();

const topicInput = z.object({
  title: z.string().trim().min(1).max(160),
  position: z.number().int().min(1).max(10000)
}).strict();

const lessonInput = topicInput.extend({
  content: z.string().max(100000).default(""),
  required: z.boolean().default(true)
}).strict();

export class CourseAccessError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "CourseAccessError";
  }
}

type Actor = { id: string; organizationId: string };

export function courseService(db: PrismaClient) {
  async function author(actor: Actor, tx: Prisma.TransactionClient = db) {
    const user = await tx.user.findFirst({
      where: { id: actor.id, organizationId: actor.organizationId, active: true }
    });
    if (!user || !["ADMIN", "AUTHOR", "INSTRUCTOR"].includes(user.role)) {
      throw new CourseAccessError(403, "Course author access required");
    }
    return user;
  }

  async function ownedDraft(actor: Actor, courseId: string, tx: Prisma.TransactionClient) {
    const user = await author(actor, tx);
    await tx.$queryRaw`SELECT id FROM courses WHERE id = ${courseId} AND "organizationId" = ${actor.organizationId} FOR UPDATE`;
    const course = await tx.course.findFirst({
      where: {
        id: courseId,
        organizationId: user.organizationId,
        ...(user.role === "ADMIN" ? {} : { ownerId: user.id })
      }
    });
    if (!course) throw new CourseAccessError(404, "Course not found");
    if (course.status !== "DRAFT") throw new CourseAccessError(409, "Course must be a draft");
    return course;
  }

  return {
    async createCourse(actor: Actor, input: unknown) {
      const user = await author(actor);
      const data = courseInput.parse(input);
      return db.course.create({ data: {
        ...data, organizationId: user.organizationId, ownerId: user.id
      }});
    },
    async addTopic(actor: Actor, courseId: string, input: unknown) {
      return db.$transaction(async tx => {
        const course = await ownedDraft(actor, courseId, tx);
        return tx.topic.create({ data: { ...topicInput.parse(input), courseId: course.id } });
      });
    },
    async addLesson(actor: Actor, courseId: string, topicId: string, input: unknown) {
      return db.$transaction(async tx => {
        const course = await ownedDraft(actor, courseId, tx);
        const topic = await tx.topic.findFirst({ where: { id: topicId, courseId: course.id } });
        if (!topic) throw new CourseAccessError(404, "Topic not found");
        return tx.lesson.create({ data: { ...lessonInput.parse(input), courseId: course.id, topicId: topic.id } });
      });
    },
    async listCatalog(organizationId: string, page = 1) {
      const currentPage = z.number().int().min(1).max(10000).parse(page);
      return db.course.findMany({
        where: { organizationId, status: "PUBLISHED" },
        select: { id: true, slug: true, title: true, description: true },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (currentPage - 1) * 20,
        take: 20
      });
    }
  };
}
