import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(5100),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().url(),
  FRONTEND_URL: z.string().url(),
  ANALYTICS_SERVICE_URL: z.string().url()
});

export const env = schema.parse(process.env);
