import { Redis } from "ioredis";
import { env } from "./env.js";

export const redis = new Redis(env.REDIS_URL, {
  connectTimeout: 3000,
  commandTimeout: 3000,
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false
});

redis.on("error", () => {
  console.error("Redis connection unavailable");
});
