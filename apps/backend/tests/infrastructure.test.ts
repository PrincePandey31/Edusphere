import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";

const options = {
  origin: "http://localhost:3100",
  databaseCheck: async () => true,
  redisCheck: async () => true
};

describe("EduSphere infrastructure", () => {
  it("returns API health", async () => {
    const response = await request(createApp(options))
      .get("/health");

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
    expect(response.headers["x-request-id"]).toBeDefined();
  });

  it("returns readiness when dependencies are available", async () => {
    const response = await request(createApp(options))
      .get("/ready");

    expect(response.status).toBe(200);
    expect(response.body.database).toBe(true);
    expect(response.body.redis).toBe(true);
  });

  it("handles database failures", async () => {
    const app = createApp({
      ...options,
      databaseCheck: async () => {
        throw new Error("Database unavailable");
      }
    });

    const response = await request(app).get("/ready");

    expect(response.status).toBe(503);
    expect(response.body.database).toBe(false);
  });

  it("handles Redis failures", async () => {
    const app = createApp({
      ...options,
      redisCheck: async () => {
        throw new Error("Redis unavailable");
      }
    });

    const response = await request(app).get("/ready");

    expect(response.status).toBe(503);
    expect(response.body.redis).toBe(false);
  });

  it("returns a safe error for unknown routes", async () => {
    const response = await request(createApp(options))
      .get("/unknown");

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
  });

  it("rejects malformed JSON", async () => {
    const response = await request(createApp(options))
      .post("/api/v1")
      .set("Content-Type", "application/json")
      .send("{invalid");

    expect(response.status).toBe(400);
  });
});
