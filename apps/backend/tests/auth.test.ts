import { beforeAll, afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAuthRouter } from "../src/modules/auth/routes.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const enabled = process.env.EDUSPHERE_PHASE4_TEST === "1";
const password = "phase4-test-password";
const secret = "test-only-secret-at-least-thirty-two-bytes";
describe.skipIf(!enabled)("authentication and learning authorization", () => {
  let db: PrismaClient;
  let app: ReturnType<typeof createApp>;
  let author: string, learner: string, outsider: string, courseId: string;
  const bearer = (token: string) => `Bearer ${token}`;
  async function login(email: string, organization = "test-one") {
    return request(app).post("/api/v1/auth/login").send({ email, organization, password });
  }
  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!/\/edusphere_p4_[a-f0-9]{12}$/.test(url)) throw new Error("Use isolated Phase 4 database");
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    const org = await db.organization.create({ data: { slug: "test-one", name: "Test One" } });
    const other = await db.organization.create({ data: { slug: "test-two", name: "Test Two" } });
    const passwordHash = await hashPassword(password);
    for (const [email, role, organizationId] of [["author@test.local", "AUTHOR", org.id], ["learner@test.local", "LEARNER", org.id], ["outside@test.local", "AUTHOR", other.id]] as const) {
      await db.user.create({ data: { email, name: email, role, organizationId, passwordHash } });
    }
    app = createApp({ origin: "http://localhost:3100", databaseCheck: async () => true, redisCheck: async () => true, apiRouter: createAuthRouter(db, secret, "test-one") });
    author = (await login("author@test.local")).body.data.accessToken;
    learner = (await login("learner@test.local")).body.data.accessToken;
    outsider = (await login("outside@test.local", "test-two")).body.data.accessToken;
    courseId = (await request(app).post("/api/v1/courses").set("Authorization", bearer(author)).send({ title: "Test course", slug: "test-course" })).body.data.id;
  }, 30000);
  afterAll(async () => { await db?.$disconnect(); });
  it("rejects missing credentials", async () => { expect((await request(app).get("/api/v1/courses")).status).toBe(401); });
  it("rejects invalid password", async () => { expect((await request(app).post("/api/v1/auth/login").send({ email: "author@test.local", organization: "test-one", password: "wrong" })).status).toBe(401); });
  it("registers learners without exposing hashes", async () => {
    const r = await request(app).post("/api/v1/auth/register").send({ email: "new@test.local", organization: "test-one", name: "New Learner", password });
    expect(r.status).toBe(201); expect(r.body.data.role).toBe("LEARNER"); expect(r.body.data.passwordHash).toBeUndefined();
  });
  it("rejects role injection", async () => { expect((await request(app).post("/api/v1/auth/register").send({ email: "bad@test.local", organization: "test-one", name: "Bad User", password, role: "ADMIN" })).status).toBe(400); });
  it("denies authoring to learners", async () => { expect((await request(app).post("/api/v1/courses").set("Authorization", bearer(learner)).send({ title: "Denied course", slug: "denied-course" })).status).toBe(403); });
  it("allows owner to add a topic", async () => { expect((await request(app).post(`/api/v1/courses/${courseId}/topics`).set("Authorization", bearer(author)).send({ title: "Topic", position: 1 })).status).toBe(201); });
  it("blocks cross-tenant mutation", async () => { expect((await request(app).post(`/api/v1/courses/${courseId}/topics`).set("Authorization", bearer(outsider)).send({ title: "Outside", position: 2 })).status).toBe(404); });
  it("rotates refresh tokens and revokes sessions", async () => {
    const initial = (await login("author@test.local")).body.data;
    const [a,b] = await Promise.all([1,2].map(() => request(app).post("/api/v1/auth/refresh").send({ refreshToken: initial.refreshToken })));
    expect([a.status,b.status].sort()).toEqual([200,401]);
    const next = (a.status === 200 ? a : b).body.data;
    expect((await request(app).post("/api/v1/auth/logout").set("Authorization", bearer(next.accessToken))).status).toBe(204);
    expect((await request(app).get("/api/v1/auth/me").set("Authorization", bearer(next.accessToken))).status).toBe(401);
  });
});
