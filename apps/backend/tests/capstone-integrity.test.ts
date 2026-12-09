import { beforeAll, afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAuthRouter } from "../src/modules/auth/routes.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const enabled = process.env.EDUSPHERE_PHASE12_TEST === "1";
const password = "phase6-test-password";
const secret = "test-only-phase-six-secret-at-least-32-bytes";
const quiz = { maxAttempts: 1, passPercent: 70, questions: [{ prompt: "Which is Python?", options: { A: "Language", B: "Database" }, correctKey: "A", points: 2 }] };

describe.skipIf(!enabled)("capstone concurrency and integrity", () => {
  let db: PrismaClient;
  let app: ReturnType<typeof createApp>;
  let author: string, learner: string, peer: string, assessor: string, outsider: string;
  const base = "/api/v1";
  const post = (path: string, token: string, data: object = {}) => request(app).post(base + path).set("Authorization", `Bearer ${token}`).send(data);
  const get = (path: string, token: string) => request(app).get(base + path).set("Authorization", `Bearer ${token}`);
  function ok(response: {status: number; body: any}, status = 200) { expect(response.status, JSON.stringify(response.body)).toBe(status); return response.body.data; }
  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!/\/edusphere_p12_[a-f0-9]{12}$/.test(url)) throw new Error("Use isolated Phase 12 database");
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
  it("blocks certificate and forged progress before lesson completion", async () => {
    const f = await setup({ complete: false });
    expect((await post(`${f.path}/certificate`, learner)).status).toBe(403);
    expect((await post(`${f.path}/lessons/${f.lessonId}/complete`, learner, { percent: 100 })).status).toBe(400);
    expect((await get(`${f.path}/progress`, peer)).status).toBe(404);
    expect(await db.lessonProgress.count({ where: { enrollmentId: f.enrollmentId } })).toBe(0);
  });
  it("allows only one of simultaneous distinct attempt keys", async () => {
    const f = await setup();
    const path = `${f.path}/assessments/${f.assessmentId}/attempts`;
    const results = await Promise.all(["parallel-001", "parallel-002"].map(requestKey => post(path, learner, { requestKey })));
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    expect(await db.attempt.count({ where: { enrollmentId: f.enrollmentId } })).toBe(1);
  });
  it("commits exactly one of two conflicting exam submissions", async () => {
    const f = await setup(); const a = await attempt(f);
    expect(a.detail.version.questions[0]).not.toHaveProperty("correctKey");
    const path = `${f.path}/attempts/${a.id}/submit`;
    const results = await Promise.all(["A", "B"].map(answer => post(path, learner, { answers: { [a.question]: answer } })));
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    const saved = await db.attempt.findUniqueOrThrow({ where: { id: a.id } });
    expect(Number(saved.score)).toBe(results.find(r => r.status === 200)!.body.data.score);
  });
  it("deduplicates simultaneous assignment submissions", async () => {
    const f = await setup({ assignment: true });
    const path = `${f.path}/assignments/${f.assignmentId}/submit`;
    const responses = await Promise.all([1,2].map(() => post(path, learner, { content: "Python is a language" })));
    expect(ok(responses[0]).id).toBe(ok(responses[1]).id);
    expect(await db.submission.count({ where: { enrollmentId: f.enrollmentId, assignmentId: f.assignmentId } })).toBe(1);
  });
  it("issues one certificate despite parallel requests and rejects peer access", async () => {
    const f = await setup(); const a = await attempt(f);
    ok(await post(`${f.path}/attempts/${a.id}/submit`, learner, { answers: { [a.question]: "A" } }));
    expect((await post(`${f.path}/certificate`, peer)).status).toBe(404);
    const results = await Promise.all([1,2].map(() => post(`${f.path}/certificate`, learner)));
    expect(ok(results[0]).id).toBe(ok(results[1]).id);
    expect(await db.certificate.count({ where: { enrollmentId: f.enrollmentId } })).toBe(1);
  });
});
