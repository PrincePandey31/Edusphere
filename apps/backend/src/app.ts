import express from "express";
import cors from "cors";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";

type DependencyCheck = () => Promise<unknown>;

interface AppOptions {
  apiRouter?: import("express").Router;
  origin: string;
  databaseCheck: DependencyCheck;
  redisCheck: DependencyCheck;
}

export function createApp(options: AppOptions) {
  const app = express();

  app.disable("x-powered-by");

  app.use(pinoHttp({
    genReqId: (_req, res) => {
      const id = randomUUID();
      res.setHeader("X-Request-ID", id);
      return id;
    },
    redact: [
      "req.headers.authorization",
      "req.headers.cookie",
      "res.headers.set-cookie"
    ]
  }));

  app.use(helmet());

  app.use(cors({
    origin: options.origin,
    credentials: true
  }));

  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "edusphere-api"
    });
  });

  app.get("/ready", async (_req, res) => {
    const results = await Promise.allSettled([
      Promise.resolve().then(options.databaseCheck),
      Promise.resolve().then(options.redisCheck)
    ]);

    const database = results[0].status === "fulfilled";
    const redis = results[1].status === "fulfilled";
    const ready = database && redis;

    res.status(ready ? 200 : 503).json({
      status: ready ? "ready" : "unavailable",
      database,
      redis
    });
  });

  app.get("/api/v1", (_req, res) => {
    res.json({
      success: true,
      message: "EduSphere API",
      version: "1.0"
    });
  });

  if (options.apiRouter) app.use("/api/v1", options.apiRouter);

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      message: "Resource not found"
    });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status;

    req.log.error({ status }, "Request failed");

    res.status(status === 400 ? 400 : status === 413 ? 413 : 500).json({
      success: false,
      message: status === 400
        ? "Invalid request"
        : status === 413
          ? "Request too large"
          : "Internal server error"
    });
  });

  return app;
}



