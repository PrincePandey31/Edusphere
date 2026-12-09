import { beforeAll, afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAuthRouter } from "../src/modules/auth/routes.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const enabled = process.env.EDUSPHERE_PHASE8_TEST === "1";
const password = "phase6-test-password";
const secret = "test-only-phase-six-secret-at-least-32-bytes";
const quiz = { maxAttempts: 1, passPercent: 70, questions: [{ prompt: "Which is Python?", options: { A: "Language", B: "Database" }, correctKey: "A", points: 2 }] };

describe.skipIf(!enabled)("portal authorization", () => {
  let db: PrismaClient;
  let app: ReturnType<typeof createApp>;
  let author: string, learner: string, peer: string, assessor: string, outsider: string;
  const base = "/api/v1";
  const post = (path: string, token: string, data: object = {}) => request(app).post(base + path).set("Authorization", `Bearer ${token}`).send(data);
  const get = (path: string, token: string) => request(app).get(base + path).set("Authorization", `Bearer ${token}`);
  function ok(response: {status: number; body: any}, status = 200) { expect(response.status, JSON.stringify(response.body)).toBe(status); return response.body.data; }
  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!/\/edusphere_p8_[a-f0-9]{12}$/.test(url)) throw new Error("Use isolated Phase 8 database");
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    const org = await db.organization.create({ data: { slug: "phase-six", name: "Phase Six" } });
    const other = await db.organization.create({ data: { slug: "other", name: "Other" } });
    const passwordHash = await hashPassword(password);
    const users = [["author@test.local", "AUTHOR", org.id], ["learner@test.local", "LEARNER", org.id], ["peer@test.local", "LEARNER", org.id], ["assessor@test.local", "ASSESSOR", org.id], ["outside@test.local", "AUTHOR", other.id]] as const;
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
  it("requires authentication and excludes learners from staff routes", async () => {
    expect((await request(app).get(base + "/courses/manage")).status).toBe(401);
    expect((await get("/courses/manage", learner)).status).toBe(403);
  });
  it("lists drafts for their owner only", async () => {
    const { courseId } = await draft();
    expect(ok(await get("/courses/manage", author)).some((c: {id:string}) => c.id === courseId)).toBe(true);
    expect((await get(`/courses/${courseId}/manage`, outsider)).status).toBe(404);
    expect((await get(`/courses/${courseId}/manage`, assessor)).status).toBe(404);
    expect(ok(await get(`/courses/${courseId}/manage`, author)).topics[0].lessons.length).toBe(1);
  });
  it("protects attempt history and excludes answer keys", async () => {
    const {courseId, lessonId} = await draft();
    const assessment = ok(await post(`/courses/${courseId}/assessments`, author, {title:"Quiz", ...quiz}),201);
    ok(await post(`/courses/${courseId}/publish`,author));
    const e = ok(await post(`/courses/${courseId}/enroll`,learner));
    ok(await post(`/enrollments/${e.id}/lessons/${lessonId}/complete`,learner));
    ok(await post(`/enrollments/${e.id}/assessments/${assessment.id}/attempts`,learner,{requestKey:"portal-test-key"}));
    const history = ok(await get(`/enrollments/${e.id}/attempts`,learner));
    expect(history.length).toBe(1);
    expect(JSON.stringify(history)).not.toContain("correctKey");
    expect((await get(`/enrollments/${e.id}/attempts`,peer)).status).toBe(404);
  });
});
