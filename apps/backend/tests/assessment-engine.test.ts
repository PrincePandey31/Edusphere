import { beforeAll, afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAuthRouter } from "../src/modules/auth/routes.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const enabled = process.env.EDUSPHERE_PHASE6_TEST === "1";
const password = "phase6-test-password";
const secret = "test-only-phase-six-secret-at-least-32-bytes";
const quiz = { maxAttempts: 1, passPercent: 70, questions: [{ prompt: "Which is Python?", options: { A: "Language", B: "Database" }, correctKey: "A", points: 2 }] };

describe.skipIf(!enabled)("assessment, grading and certificate engine", () => {
  let db: PrismaClient;
  let app: ReturnType<typeof createApp>;
  let author: string, learner: string, peer: string, assessor: string, outsider: string;
  const base = "/api/v1";
  const post = (path: string, token: string, data: object = {}) => request(app).post(base + path).set("Authorization", `Bearer ${token}`).send(data);
  const get = (path: string, token: string) => request(app).get(base + path).set("Authorization", `Bearer ${token}`);
  function ok(response: {status: number; body: any}, status = 200) { expect(response.status, JSON.stringify(response.body)).toBe(status); return response.body.data; }
  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!/\/edusphere_p6_[a-f0-9]{12}$/.test(url)) throw new Error("Use isolated Phase 6 database");
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    const org = await db.organization.create({ data: { slug: "phase-six", name: "Phase Six" } });
    const other = await db.organization.create({ data: { slug: "other", name: "Other" } });
    const passwordHash = await hashPassword(password);
    const users = [["author@test.local", "AUTHOR", org.id], ["learner@test.local", "LEARNER", org.id], ["peer@test.local", "LEARNER", org.id], ["assessor@test.local", "ASSESSOR", org.id], ["outside@test.local", "ASSESSOR", other.id]] as const;
    for (const [email, role, organizationId] of users) await db.user.create({ data: { email, name: email, role, organizationId, passwordHash } });
    app = createApp({ origin: "http://localhost:3100", databaseCheck: async () => true, redisCheck: async () => true, apiRouter: createAuthRouter(db, secret) });
    async function login(email: string, organization = "phase-six") { return ok(await request(app).post(base + "/auth/login").send({ email, organization, password })).accessToken as string; }
    author = await login(users[0][0]); learner = await login(users[1][0]); peer = await login(users[2][0]); assessor = await login(users[3][0]); outsider = await login(users[4][0], "other");
  }, 30000);
  afterAll(async () => { await db?.$disconnect(); });
  let n = 0;
  async function draft() {
    const c = ok(await post("/courses", author, { title: "Assessment course", slug: `assessment-course-${++n}` }), 201);
    const t = ok(await post(`/courses/${c.id}/topics`, author, { title: "Basics", position: 1 }), 201);
    const l = ok(await post(`/courses/${c.id}/topics/${t.id}/lessons`, author, { title: "Lesson", position: 1 }), 201);
    return { courseId: c.id as string, lessonId: l.id as string };
  }
  async function setup({ expired = false, complete = true, assignment = false } = {}) {
    const { courseId, lessonId } = await draft();
    const assessment = ok(await post(`/courses/${courseId}/assessments`, author, { title: "Exam", ...quiz, ...(expired ? { deadline: "2020-01-01T00:00:00Z" } : {}) }), 201);
    const task = assignment ? ok(await post(`/courses/${courseId}/assignments`, author, { title: "Project", instructions: "Explain Python", criteria: [{ label: "Correctness", maxPoints: 10 }] }), 201) : null;
    ok(await post(`/courses/${courseId}/publish`, author));
    const e = ok(await post(`/courses/${courseId}/enroll`, learner));
    const path = `/enrollments/${e.id}`;
    if (complete) ok(await post(`${path}/lessons/${lessonId}/complete`, learner));
    return { courseId, path, lessonId, enrollmentId: e.id as string, assessmentId: assessment.id as string, assignmentId: task?.id as string, criterionId: task?.criteria[0].id as string };
  }
  async function attempt(f: Awaited<ReturnType<typeof setup>>) {
    const a = ok(await post(`${f.path}/assessments/${f.assessmentId}/attempts`, learner, { requestKey: "attempt-001" }));
    const detail = ok(await get(`${f.path}/attempts/${a.id}`, learner));
    return { id: a.id as string, question: detail.version.questions[0].id as string, detail };
  }
  async function pass(f: Awaited<ReturnType<typeof setup>>) { const a = await attempt(f); return ok(await post(`${f.path}/attempts/${a.id}/submit`, learner, { answers: { [a.question]: "A" } })); }
  it("rejects unauthenticated requests", async () => { expect((await request(app).get(base + "/enrollments/00000000-0000-4000-8000-000000000001/assessments")).status).toBe(401); });
  it("restricts authoring and validates answer keys", async () => {
    const { courseId } = await draft();
    expect((await post(`/courses/${courseId}/assessments`, learner, { title: "Exam", ...quiz })).status).toBe(403);
    expect((await post(`/courses/${courseId}/assessments`, author, { title: "Exam", ...quiz, questions: [{ ...quiz.questions[0], correctKey: "C" }] })).status).toBe(400);
  });
  it("versions assessments and freezes published courses", async () => {
    const { courseId } = await draft();
    const a = ok(await post(`/courses/${courseId}/assessments`, author, { title: "Exam", ...quiz }), 201);
    const v = ok(await post(`/courses/${courseId}/assessments/${a.id}/versions`, author, quiz), 201);
    expect(v.version).toBe(2);
    ok(await post(`/courses/${courseId}/publish`, author));
    expect((await post(`/courses/${courseId}/assessments/${a.id}/versions`, author, quiz)).status).toBe(409);
  });
  it("blocks attempts before required lessons are complete", async () => {
    const f = await setup({ complete: false });
    expect((await post(`${f.path}/assessments/${f.assessmentId}/attempts`, learner, { requestKey: "attempt-001" })).status).toBe(403);
  });
  it("rejects expired assessments", async () => {
    const f = await setup({ expired: true });
    expect((await post(`${f.path}/assessments/${f.assessmentId}/attempts`, learner, { requestKey: "attempt-001" })).status).toBe(409);
  });
  it("hides answer keys and blocks peer access", async () => {
    const f = await setup(); const a = await attempt(f);
    expect(a.detail.version.questions[0]).not.toHaveProperty("correctKey");
    expect((await get(`${f.path}/attempts/${a.id}`, peer)).status).toBe(404);
  });
  it("deduplicates concurrent attempt starts and enforces limits", async () => {
    const f = await setup(); const path = `${f.path}/assessments/${f.assessmentId}/attempts`;
    const results = await Promise.all([post(path, learner, { requestKey: "attempt-001" }), post(path, learner, { requestKey: "attempt-001" })]);
    expect(ok(results[0]).id).toBe(ok(results[1]).id);
    expect(await db.attempt.count({ where: { enrollmentId: f.enrollmentId } })).toBe(1);
    expect((await post(path, learner, { requestKey: "attempt-002" })).status).toBe(409);
  });
  it("grades on the server and rejects altered repeat submissions", async () => {
    const f = await setup(); const a = await attempt(f); const path = `${f.path}/attempts/${a.id}/submit`;
    expect((await post(path, learner, { answers: {}, score: 100 })).status).toBe(400);
    const data = { answers: { [a.question]: "A" } };
    expect(ok(await post(path, learner, data)).score).toBe(100);
    expect(ok(await post(path, learner, data)).passed).toBe(true);
    expect((await post(path, learner, { answers: { [a.question]: "B" } })).status).toBe(409);
  });
  it("blocks certificates for failed exams", async () => {
    const f = await setup(); const a = await attempt(f);
    expect(ok(await post(`${f.path}/attempts/${a.id}/submit`, learner, { answers: { [a.question]: "B" } })).passed).toBe(false);
    expect((await post(`${f.path}/certificate`, learner)).status).toBe(403);
  });
  it("deduplicates assignments and denies grading by unauthorized users", async () => {
    const f = await setup({ assignment: true }); const path = `${f.path}/assignments/${f.assignmentId}/submit`;
    const s = ok(await post(path, learner, { content: "Python is a language" }));
    expect(ok(await post(path, learner, { content: "Python is a language" })).id).toBe(s.id);
    expect((await post(path, learner, { content: "Changed" })).status).toBe(409);
    const g = `/courses/${f.courseId}/assignments/${f.assignmentId}/submissions/${s.id}/grade`;
    const body = { scores: [{ criterionId: f.criterionId, points: 10 }], feedback: "Good" };
    expect((await post(g, learner, body)).status).toBe(403);
    expect((await post(g, outsider, body)).status).toBe(404);
  });
  it("validates rubric limits and protects finalized grades", async () => {
    const f = await setup({ assignment: true });
    const s = ok(await post(`${f.path}/assignments/${f.assignmentId}/submit`, learner, { content: "Python is a language" }));
    const g = `/courses/${f.courseId}/assignments/${f.assignmentId}/submissions/${s.id}/grade`;
    const body = (points: number) => ({ scores: [{ criterionId: f.criterionId, points }], feedback: "Reviewed" });
    expect((await post(g, assessor, body(11))).status).toBe(400);
    expect(ok(await post(g, assessor, body(8))).status).toBe("GRADED");
    expect((await post(g, assessor, body(10))).status).toBe(409);
  });
  it("issues one certificate only after lessons, exams and assignments pass", async () => {
    const f = await setup({ assignment: true });
    expect((await post(`${f.path}/certificate`, learner)).status).toBe(403);
    await pass(f);
    expect((await post(`${f.path}/certificate`, learner)).status).toBe(403);
    const s = ok(await post(`${f.path}/assignments/${f.assignmentId}/submit`, learner, { content: "Python is a language" }));
    ok(await post(`/courses/${f.courseId}/assignments/${f.assignmentId}/submissions/${s.id}/grade`, assessor, { scores: [{ criterionId: f.criterionId, points: 8 }], feedback: "Passed" }));
    const results = await Promise.all([post(`${f.path}/certificate`, learner), post(`${f.path}/certificate`, learner)]);
    expect(ok(results[0]).serial).toBe(ok(results[1]).serial);
    expect(await db.certificate.count({ where: { enrollmentId: f.enrollmentId } })).toBe(1);
    expect((await db.enrollment.findUniqueOrThrow({ where: { id: f.enrollmentId } })).status).toBe("COMPLETED");
    expect((await get(`${f.path}/certificate`, peer)).status).toBe(404);
  }, 20000);
});
