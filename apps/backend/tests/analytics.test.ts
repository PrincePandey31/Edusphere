import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAuthRouter } from "../src/modules/auth/routes.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const enabled = process.env.EDUSPHERE_PHASE7_TEST === "1";
const password = "phase6-test-password";
const secret = "test-only-phase-six-secret-at-least-32-bytes";
const quiz = { maxAttempts: 1, passPercent: 70, questions: [{ prompt: "Which is Python?", options: { A: "Language", B: "Database" }, correctKey: "A", points: 2 }] };

describe.skipIf(!enabled)("analytics authorization and dependency handling", () => {
  let db: PrismaClient;
  let app: ReturnType<typeof createApp>;
  let author: string, learner: string, peer: string, assessor: string, outsider: string;
  const base = "/api/v1";
  const post = (path: string, token: string, data: object = {}) => request(app).post(base + path).set("Authorization", `Bearer ${token}`).send(data);
  const get = (path: string, token: string) => request(app).get(base + path).set("Authorization", `Bearer ${token}`);
  function ok(response: {status: number; body: any}, status = 200) { expect(response.status, JSON.stringify(response.body)).toBe(status); return response.body.data; }
  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!/\/edusphere_p7_[a-f0-9]{12}$/.test(url)) throw new Error("Use isolated Phase 7 database");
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
  it("requires authentication and rejects learners", async () => {
    const { courseId } = await draft();
    expect((await request(app).get(base + `/courses/${courseId}/analytics`)).status).toBe(401);
    expect((await get(`/courses/${courseId}/analytics`, learner)).status).toBe(403);
  });
  it("rejects cross-tenant access", async () => {
    const { courseId } = await draft();
    expect((await get(`/courses/${courseId}/analytics`, outsider)).status).toBe(404);
  });
  it("requests an authorized report and handles dependency failure", async () => {
    const { courseId } = await draft();
    const old = process.env.ANALYTICS_INTERNAL_TOKEN;
    process.env.ANALYTICS_INTERNAL_TOKEN = "test-only-token";
    const mock = vi.spyOn(globalThis, "fetch");
    try {
      mock.mockResolvedValueOnce(new Response(JSON.stringify({ enrollmentCount: 0, completedCount: 0, completionRate: 0, averageProgress: 0, averageAssessmentScore: null, atRiskCount: 0, learners: [] }), { status: 200 }));
      const response = await get(`/courses/${courseId}/analytics`, author);
      expect(response.status).toBe(200);
      expect(response.body.data.enrollmentCount).toBe(0);
      expect(JSON.parse(String(mock.mock.calls[0][1]?.body))).toEqual({ learners: [] });
      mock.mockRejectedValueOnce(new Error("Unavailable"));
      expect((await get(`/courses/${courseId}/analytics`, author)).status).toBe(503);
    } finally {
      mock.mockRestore();
      if (old === undefined) delete process.env.ANALYTICS_INTERNAL_TOKEN; else process.env.ANALYTICS_INTERNAL_TOKEN = old;
    }
  });
});
