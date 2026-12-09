import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { CourseAccessError } from "../courses/service.js";

type Tx = Prisma.TransactionClient;
type Actor = { id: string; organizationId: string };
const id = z.string().uuid();
const empty = z.object({}).strict();
const title = z.string().trim().min(1).max(160);
const deadline = z.iso.datetime({ offset: true }).transform(v => new Date(v)).optional();
const question = z.object({ prompt: z.string().trim().min(1).max(4000), options: z.record(z.string().regex(/^[A-Z]$/), z.string().min(1).max(1000)), correctKey: z.string(), points: z.number().int().min(1).max(100) }).strict().refine(q => Object.keys(q.options).length >= 2 && Object.hasOwn(q.options, q.correctKey), "Invalid question options");
const versionInput = z.object({ maxAttempts: z.number().int().min(1).max(20).default(3), passPercent: z.number().int().min(1).max(100).default(70), deadline, questions: z.array(question).min(1).max(50) }).strict();
const assessmentInput = versionInput.extend({ title });
const assignmentInput = z.object({ title, instructions: z.string().min(1).max(10000), deadline, criteria: z.array(z.object({ label: title, maxPoints: z.number().int().min(1).max(1000) }).strict()).min(1).max(30) }).strict();
const startInput = z.object({ requestKey: z.string().min(8).max(100) }).strict();
const answerInput = z.object({ answers: z.record(id, z.string().regex(/^[A-Z]$/)) }).strict();
const submitInput = z.object({ content: z.string().trim().min(1).max(30000) }).strict();
const gradeInput = z.object({ scores: z.array(z.object({ criterionId: id, points: z.number().int().min(0).max(1000) }).strict()).min(1).max(30), feedback: z.string().trim().min(1).max(10000) }).strict();
const missing = () => new CourseAccessError(404, "Resource not found");
const conflict = (message: string) => new CourseAccessError(409, message);
const forbidden = (message: string) => new CourseAccessError(403, message);
function checkDeadline(value: Date | null) { if (value && value.getTime() <= Date.now()) throw conflict("Deadline has passed"); }
const safeQuestion = { id: true, position: true, prompt: true, options: true, points: true } as const;
const safeAttempt = { id: true, versionId: true, number: true, status: true, score: true, startedAt: true, submittedAt: true } as const;

export function assessmentService(db: PrismaClient) {
  async function user(tx: Tx, actor: Actor) {
    const record = await tx.user.findFirst({ where: { id: actor.id, organizationId: actor.organizationId, active: true } });
    if (!record) throw forbidden("User access required");
    return record;
  }
  async function draft(tx: Tx, actor: Actor, courseId: string) {
    const current = await user(tx, actor);
    if (!["ADMIN", "AUTHOR", "INSTRUCTOR"].includes(current.role)) throw forbidden("Course author access required");
    await tx.$queryRaw`SELECT id FROM courses WHERE id = ${courseId} AND "organizationId" = ${actor.organizationId} FOR UPDATE`;
    const course = await tx.course.findFirst({ where: { id: courseId, organizationId: actor.organizationId, ...(current.role === "ADMIN" ? {} : { ownerId: current.id }) } });
    if (!course) throw missing();
    if (course.status !== "DRAFT") throw conflict("Course must be a draft");
    return course;
  }
  async function enrollment(tx: Tx, actor: Actor, enrollmentId: string, lock = false) {
    if ((await user(tx, actor)).role !== "LEARNER") throw forbidden("Learner access required");
    if (lock) await tx.$queryRaw`SELECT id FROM enrollments WHERE id = ${enrollmentId} AND "organizationId" = ${actor.organizationId} AND "learnerId" = ${actor.id} FOR UPDATE`;
    const record = await tx.enrollment.findFirst({ where: { id: enrollmentId, organizationId: actor.organizationId, learnerId: actor.id, status: { in: ["ACTIVE", "COMPLETED"] }, course: { status: "PUBLISHED" } } });
    if (!record) throw missing();
    return record;
  }
  async function contentComplete(tx: Tx, record: { id: string; courseId: string }) {
    const total = await tx.lesson.count({ where: { courseId: record.courseId, required: true } });
    const done = await tx.lessonProgress.count({ where: { enrollmentId: record.id, completedAt: { not: null }, lesson: { required: true } } });
    return total > 0 && total === done;
  }
  async function currentVersion(tx: Tx, courseId: string, assessmentId: string) {
    const version = await tx.assessmentVersion.findFirst({ where: { courseId, assessmentId, publishedAt: { not: null } }, orderBy: { version: "desc" } });
    if (!version) throw missing();
    return version;
  }
  async function createVersion(tx: Tx, courseId: string, assessmentId: string, version: number, data: z.infer<typeof versionInput>) {
    const { questions, ...policy } = data;
    return tx.assessmentVersion.create({ data: { ...policy, courseId, assessmentId, version, publishedAt: new Date(), questions: { create: questions.map((q, i) => ({ ...q, position: i + 1 })) } }, select: { id: true, version: true, maxAttempts: true, passPercent: true, deadline: true, publishedAt: true } });
  }
  async function eligibility(tx: Tx, record: { id: string; courseId: string }) {
    const content = await contentComplete(tx, record);
    const assessments = await tx.assessment.findMany({ where: { courseId: record.courseId }, include: { versions: { where: { publishedAt: { not: null } }, orderBy: { version: "desc" }, take: 1 } } });
    let passedAssessments = 0;
    for (const assessment of assessments) {
      const version = assessment.versions[0];
      if (version && await tx.attempt.findFirst({ where: { enrollmentId: record.id, versionId: version.id, status: "GRADED", score: { gte: version.passPercent } }, select: { id: true } })) passedAssessments++;
    }
    const assignments = await tx.assignment.findMany({ where: { courseId: record.courseId }, include: { criteria: true, submissions: { where: { enrollmentId: record.id, status: "GRADED" }, include: { rubricScores: true } } } });
    let passedAssignments = 0;
    for (const assignment of assignments) {
      const submission = assignment.submissions[0];
      const max = assignment.criteria.reduce((sum, c) => sum + c.maxPoints, 0);
      const earned = submission?.rubricScores.reduce((sum, s) => sum + Number(s.points), 0) ?? 0;
      if (submission && max > 0 && submission.rubricScores.length === assignment.criteria.length && earned * 100 >= max * 70) passedAssignments++;
    }
    return { contentComplete: content, passedAssessments, requiredAssessments: assessments.length, passedAssignments, requiredAssignments: assignments.length, eligible: content && passedAssessments === assessments.length && passedAssignments === assignments.length };
  }
  return {
    async createAssessment(actor: Actor, courseId: string, input: unknown) {
      id.parse(courseId); const { title, ...data } = assessmentInput.parse(input);
      return db.$transaction(async tx => {
        await draft(tx, actor, courseId);
        const assessment = await tx.assessment.create({ data: { courseId, title } });
        return { ...assessment, version: await createVersion(tx, courseId, assessment.id, 1, data) };
      });
    },
    async addVersion(actor: Actor, courseId: string, assessmentId: string, input: unknown) {
      id.parse(courseId); id.parse(assessmentId); const data = versionInput.parse(input);
      return db.$transaction(async tx => {
        await draft(tx, actor, courseId);
        const previous = await currentVersion(tx, courseId, assessmentId);
        return createVersion(tx, courseId, assessmentId, previous.version + 1, data);
      });
    },
    async createAssignment(actor: Actor, courseId: string, input: unknown) {
      id.parse(courseId); const { criteria, ...data } = assignmentInput.parse(input);
      return db.$transaction(async tx => {
        await draft(tx, actor, courseId);
        return tx.assignment.create({ data: { ...data, courseId, criteria: { create: criteria } }, include: { criteria: true } });
      });
    },
    async list(actor: Actor, enrollmentId: string) {
      id.parse(enrollmentId);
      return db.$transaction(async tx => {
        const e = await enrollment(tx, actor, enrollmentId);
        const assessments = await tx.assessment.findMany({ where: { courseId: e.courseId }, select: { id: true, title: true, versions: { where: { publishedAt: { not: null } }, orderBy: { version: "desc" }, take: 1, select: { id: true, version: true, deadline: true, maxAttempts: true, passPercent: true } } } });
        const assignments = await tx.assignment.findMany({ where: { courseId: e.courseId }, include: { criteria: true, submissions: { where: { enrollmentId: e.id }, include: { rubricScores: true } } } });
        return { assessments, assignments, ...(await eligibility(tx, e)) };
      });
    },
    async start(actor: Actor, enrollmentId: string, assessmentId: string, input: unknown) {
      id.parse(enrollmentId); id.parse(assessmentId); const { requestKey } = startInput.parse(input);
      return db.$transaction(async tx => {
        const e = await enrollment(tx, actor, enrollmentId, true);
        const v = await currentVersion(tx, e.courseId, assessmentId);
        const existing = await tx.attempt.findUnique({ where: { enrollmentId_requestKey: { enrollmentId, requestKey } }, select: safeAttempt });
        if (existing) { if (existing.versionId !== v.id) throw conflict("Request key already used"); return existing; }
        if (e.status !== "ACTIVE" || !(await contentComplete(tx, e))) throw forbidden("Complete required lessons first");
        checkDeadline(v.deadline);
        const count = await tx.attempt.count({ where: { enrollmentId, versionId: v.id } });
        if (count >= v.maxAttempts) throw conflict("Attempt limit reached");
        if (await tx.attempt.findFirst({ where: { enrollmentId, versionId: v.id, status: "IN_PROGRESS" } })) throw conflict("Finish the current attempt first");
        return tx.attempt.create({ data: { courseId: e.courseId, enrollmentId, versionId: v.id, number: count + 1, requestKey }, select: safeAttempt });
      });
    },
    async readAttempt(actor: Actor, enrollmentId: string, attemptId: string) {
      id.parse(enrollmentId); id.parse(attemptId);
      return db.$transaction(async tx => {
        await enrollment(tx, actor, enrollmentId);
        const attempt = await tx.attempt.findFirst({ where: { id: attemptId, enrollmentId }, select: { ...safeAttempt, version: { select: { deadline: true, passPercent: true, questions: { orderBy: { position: "asc" }, select: safeQuestion } } } } });
        if (!attempt) throw missing();
        if (attempt.status !== "IN_PROGRESS") return { ...attempt, version: { deadline: attempt.version.deadline, passPercent: attempt.version.passPercent, questions: [] } };
        checkDeadline(attempt.version.deadline);
        return attempt;
      });
    },
    async submitAttempt(actor: Actor, enrollmentId: string, attemptId: string, input: unknown) {
      id.parse(enrollmentId); id.parse(attemptId); const { answers } = answerInput.parse(input);
      return db.$transaction(async tx => {
        const e = await enrollment(tx, actor, enrollmentId, true);
        const attempt = await tx.attempt.findFirst({ where: { id: attemptId, enrollmentId }, include: { version: { include: { questions: true } } } });
        if (!attempt) throw missing();
        const questions = new Map(attempt.version.questions.map(q => [q.id, q]));
        for (const [key, value] of Object.entries(answers)) { const q = questions.get(key); if (!q || !q.options || typeof q.options !== "object" || Array.isArray(q.options) || !Object.hasOwn(q.options, value)) throw new CourseAccessError(400, "Invalid answer"); }
        if (attempt.status === "GRADED") {
          const saved = attempt.answers as Record<string, string> | null;
          if (!saved || Object.keys(saved).length !== Object.keys(answers).length || Object.entries(answers).some(([k,v]) => saved[k] !== v)) throw conflict("Attempt already graded");
          return { id: attempt.id, score: Number(attempt.score), passed: Number(attempt.score) >= attempt.version.passPercent, status: attempt.status };
        }
        if (e.status !== "ACTIVE" || attempt.status !== "IN_PROGRESS") throw conflict("Attempt cannot be submitted");
        checkDeadline(attempt.version.deadline);
        const total = attempt.version.questions.reduce((sum, q) => sum + q.points, 0);
        if (!total) throw conflict("Assessment has no questions");
        const earned = attempt.version.questions.reduce((sum, q) => sum + (answers[q.id] === q.correctKey ? q.points : 0), 0);
        const score = Math.floor(earned * 10000 / total) / 100;
        await tx.attempt.update({ where: { id: attempt.id }, data: { answers, score, status: "GRADED", submittedAt: new Date() } });
        return { id: attempt.id, score, passed: score >= attempt.version.passPercent, status: "GRADED" };
      });
    },
    async submitAssignment(actor: Actor, enrollmentId: string, assignmentId: string, input: unknown) {
      id.parse(enrollmentId); id.parse(assignmentId); const { content } = submitInput.parse(input);
      return db.$transaction(async tx => {
        const e = await enrollment(tx, actor, enrollmentId, true);
        const assignment = await tx.assignment.findFirst({ where: { id: assignmentId, courseId: e.courseId } });
        if (!assignment) throw missing();
        const existing = await tx.submission.findUnique({ where: { assignmentId_enrollmentId: { assignmentId, enrollmentId } } });
        if (existing) { if (existing.content !== content) throw conflict("Assignment already submitted"); return existing; }
        if (e.status !== "ACTIVE" || !(await contentComplete(tx, e))) throw forbidden("Complete required lessons first");
        checkDeadline(assignment.deadline);
        return tx.submission.create({ data: { courseId: e.courseId, enrollmentId, assignmentId, content } });
      });
    },
    async grade(actor: Actor, courseId: string, assignmentId: string, submissionId: string, input: unknown) {
      id.parse(courseId); id.parse(assignmentId); id.parse(submissionId); const data = gradeInput.parse(input);
      return db.$transaction(async tx => {
        const current = await user(tx, actor);
        if (!["ADMIN", "ASSESSOR", "INSTRUCTOR"].includes(current.role)) throw forbidden("Grading access required");
        const course = await tx.course.findFirst({ where: { id: courseId, organizationId: actor.organizationId, status: "PUBLISHED", ...(current.role === "INSTRUCTOR" ? { ownerId: current.id } : {}) } });
        if (!course) throw missing();
        const submission = await tx.submission.findFirst({ where: { id: submissionId, courseId, assignmentId }, include: { assignment: { include: { criteria: true } } } });
        if (!submission) throw missing();
        await tx.$queryRaw`SELECT id FROM enrollments WHERE id = ${submission.enrollmentId} FOR UPDATE`;
        const currentSubmission = await tx.submission.findUniqueOrThrow({ where: { id: submission.id } });
        if (currentSubmission.status !== "SUBMITTED") throw conflict("Submission already graded");
        const limits = new Map(submission.assignment.criteria.map(c => [c.id, c.maxPoints]));
        if (data.scores.length !== limits.size || new Set(data.scores.map(s => s.criterionId)).size !== limits.size || data.scores.some(s => !limits.has(s.criterionId) || s.points > limits.get(s.criterionId)!)) throw new CourseAccessError(400, "Invalid rubric scores");
        await tx.rubricScore.createMany({ data: data.scores.map(s => ({ ...s, assignmentId, submissionId })) });
        return tx.submission.update({ where: { id: submissionId }, data: { status: "GRADED", feedback: data.feedback }, include: { rubricScores: true } });
      });
    },
    async issue(actor: Actor, enrollmentId: string, input: unknown) {
      id.parse(enrollmentId); empty.parse(input ?? {});
      return db.$transaction(async tx => {
        const e = await enrollment(tx, actor, enrollmentId, true);
        const result = await eligibility(tx, e);
        if (!result.eligible) throw forbidden("Certificate requirements not met");
        const existing = await tx.certificate.findUnique({ where: { enrollmentId } });
        if (existing?.revokedAt) throw conflict("Certificate revoked");
        if (existing) return existing;
        await tx.enrollment.update({ where: { id: enrollmentId }, data: { status: "COMPLETED", completedAt: new Date() } });
        return tx.certificate.create({ data: { enrollmentId, serial: `EDU-${randomUUID()}` } });
      });
    },
    async certificate(actor: Actor, enrollmentId: string) {
      id.parse(enrollmentId);
      return db.$transaction(async tx => {
        await enrollment(tx, actor, enrollmentId);
        const certificate = await tx.certificate.findFirst({ where: { enrollmentId, revokedAt: null } });
        if (!certificate) throw missing();
        return certificate;
      });
    },
    async submissions(actor: Actor, courseId: string, assignmentId: string, page: number) {
      id.parse(courseId); id.parse(assignmentId);
      return db.$transaction(async tx => {
        const current = await user(tx, actor);
        if (!["ADMIN", "ASSESSOR", "INSTRUCTOR"].includes(current.role)) throw forbidden("Grading access required");
        const course = await tx.course.findFirst({ where: { id: courseId, organizationId: actor.organizationId, ...(current.role === "INSTRUCTOR" ? { ownerId: current.id } : {}) } });
        if (!course) throw missing();
        return tx.submission.findMany({ where: { courseId, assignmentId }, include: { rubricScores: true }, orderBy: [{ submittedAt: "desc" }, { id: "asc" }], skip: (page - 1) * 20, take: 20 });
      });
    }
  };
}
