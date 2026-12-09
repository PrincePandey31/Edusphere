import { createApp } from "./app.js";
import { createAuthRouter } from "./modules/auth/routes.js";
import { env } from "./config/env.js";
import { prisma } from "./config/database.js";
import { redis } from "./config/redis.js";

const app = createApp({
  apiRouter: createAuthRouter(prisma, process.env.JWT_ACCESS_SECRET ?? "", process.env.OPEN_REGISTRATION_ORG ?? ""),
  origin: env.FRONTEND_URL,
  databaseCheck: () => prisma.$queryRaw`SELECT 1`,
  redisCheck: () => redis.ping()
});

const server = app.listen(env.PORT, () => {
  console.log(`EduSphere API running on port ${env.PORT}`);
});

let stopping = false;

function shutdown() {
  if (stopping) return;
  stopping = true;

  const timer = setTimeout(() => process.exit(1), 10000);
  timer.unref();

  server.close(async () => {
    try {
      redis.disconnect();
      await prisma.$disconnect();
      process.exit(0);
    } catch {
      process.exit(1);
    }
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
