import { beforeAll, afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAuthRouter } from "../src/modules/auth/routes.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const enabled = process.env.EDUSPHERE_PHASE5_TEST === "1";
const password = "phase5-test-password";
const secret = "test-only-phase-five-secret-at-least-32-bytes";
describe.skipIf(!enabled)("enrollment and lesson progress", () => {
  let db: PrismaClient;
  let app: ReturnType<typeof createApp>;
  let author: string, learner: string, peer: string, outside: string;
  let courseId: string, emptyId: string, l1: string, l2: string, l3: string, enrollmentId: string;
  const base = "/api/v1";
  const post = (path: string, token: string, data = {}) => request(app).post(base + path).set("Authorization", `Bearer ${token}`).send(data);
  const get = (path: string, token: string) => request(app).get(base + path).set("Authorization", `Bearer ${token}`);
  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!/\/edusphere_p5_[a-f0-9]{12}$/.test(url)) throw new Error("Use isolated Phase 5 database");
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    const org = await db.organization.create({ data: { slug: "test-one", name: "Test One" } });
    const other = await db.organization.create({ data: { slug: "test-two", name: "Test Two" } });
    const passwordHash = await hashPassword(password);
    const users = [["author@test.local", "AUTHOR", org.id], ["learner@test.local", "LEARNER", org.id], ["peer@test.local", "LEARNER", org.id], ["outside@test.local", "LEARNER", other.id]] as const;
    for (const [email, role, organizationId] of users) await db.user.create({ data: { email, name: email, role, organizationId, passwordHash } });
    app = createApp({ origin: "http://localhost:3100", databaseCheck: async () => true, redisCheck: async () => true, apiRouter: createAuthRouter(db, secret) });
    async function login(email: string, organization = "test-one") {
      const response = await request(app).post(base + "/auth/login").send({ email, organization, password });
      expect(response.status).toBe(200); return response.body.data.accessToken as string;
    }
    author = await login(users[0][0]); learner = await login(users[1][0]); peer = await login(users[2][0]); outside = await login(users[3][0], "test-two");
    const course = await post("/courses", author, { title: "Learning progress", slug: "learning-progress" });
    expect(course.status).toBe(201); courseId = course.body.data.id;
    emptyId = (await post("/courses", author, { title: "Empty course", slug: "empty-course" })).body.data.id;
    const topic = await post(`/courses/${courseId}/topics`, author, { title: "Topic one", position: 1 });
    expect(topic.status).toBe(201);
    const path = `/courses/${courseId}/topics/${topic.body.data.id}/lessons`;
    for (const [position, required] of [[1, true], [2, false], [3, true]] as const) {
      const response = await post(path, author, { title: `Lesson ${position}`, position, required, content: `Content ${position}` });
      expect(response.status).toBe(201);
      if (position === 1) l1 = response.body.data.id; else if (position === 2) l2 = response.body.data.id; else l3 = response.body.data.id;
    }
  }, 30000);
  afterAll(async () => { await db?.$disconnect(); });
  it("rejects unauthenticated enrollment access", async () => { expect((await request(app).get(base + "/enrollments")).status).toBe(401); });
  it("rejects enrollment in drafts", async () => { expect((await post(`/courses/${courseId}/enroll`, learner)).status).toBe(404); });
  it("requires authorized publication and required lessons", async () => {
    expect((await post(`/courses/${courseId}/publish`, learner)).status).toBe(403);
    expect((await post(`/courses/${emptyId}/publish`, author)).status).toBe(409);
  });
  it("rejects backward and self prerequisite edges", async () => {
    for (const prerequisiteId of [l1, l3]) expect((await post(`/courses/${courseId}/lessons/${l1}/prerequisites`, author, { prerequisiteId })).status).toBe(409);
  });
  it("accepts valid prerequisites and publishes", async () => {
    expect((await post(`/courses/${courseId}/lessons/${l3}/prerequisites`, author, { prerequisiteId: l2 })).status).toBe(201);
    expect((await post(`/courses/${courseId}/publish`, author)).status).toBe(200);
  });
  it("prevents post-publication content changes", async () => {
    expect((await post(`/courses/${courseId}/topics`, author, { title: "Late topic", position: 2 })).status).toBe(409);
  });
  it("rejects cross-tenant and non-learner enrollment", async () => {
    expect((await post(`/courses/${courseId}/enroll`, outside)).status).toBe(404);
    expect((await post(`/courses/${courseId}/enroll`, author)).status).toBe(403);
  });
  it("creates one enrollment even for concurrent requests", async () => {
    const responses = await Promise.all([post(`/courses/${courseId}/enroll`, learner), post(`/courses/${courseId}/enroll`, learner)]);
    expect(responses.map(r => r.status)).toEqual([200, 200]);
    enrollmentId = responses[0].body.data.id; expect(responses[1].body.data.id).toBe(enrollmentId);
  });
  it("blocks other learners from enrollment data", async () => { expect((await get(`/enrollments/${enrollmentId}/progress`, peer)).status).toBe(404); });
  it("rejects locked lesson reads and completions", async () => {
    expect((await get(`/enrollments/${enrollmentId}/lessons/${l3}`, learner)).status).toBe(403);
    expect((await post(`/enrollments/${enrollmentId}/lessons/${l3}/complete`, learner)).status).toBe(403);
    expect((await get(`/enrollments/${enrollmentId}/lessons/${l1}`, learner)).body.data.content).toBe("Content 1");
  });
  it("tracks completion idempotently and enforces optional prerequisites", async () => {
    const path = `/enrollments/${enrollmentId}/lessons/${l1}/complete`;
    const responses = await Promise.all([post(path, learner), post(path, learner)]);
    expect(responses.map(r => r.status)).toEqual([200, 200]);
    expect(responses[1].body.data.percent).toBe(50);
    expect((await post(`/enrollments/${enrollmentId}/lessons/${l3}/complete`, learner)).status).toBe(403);
    expect(await db.lessonProgress.count({ where: { enrollmentId, lessonId: l1 } })).toBe(1);
    expect((await post(`/enrollments/${enrollmentId}/lessons/${l2}/complete`, learner)).status).toBe(200);
  });
  it("reports content completion without awarding certificates", async () => {
    const path = `/enrollments/${enrollmentId}/lessons/${l3}/complete`;
    expect((await post(path, learner, { percent: 100 })).status).toBe(400);
    const response = await post(path, learner);
    expect(response.status).toBe(200); expect(response.body.data.percent).toBe(100); expect(response.body.data.contentComplete).toBe(true);
    expect((await db.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } })).status).toBe("ACTIVE");
    expect(await db.certificate.count({ where: { enrollmentId } })).toBe(0);
  });
});
