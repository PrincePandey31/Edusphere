import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { hashPassword, verifyPassword } from "./password.js";

export class AuthError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

const credentials = z.object({
  organization: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254).transform(v => v.toLowerCase()),
  password: z.string().min(1).max(128)
}).strict();
const registration = credentials.extend({ name: z.string().trim().min(2).max(100), password: z.string().min(12).max(128) }).strict();
const refreshInput = z.object({ refreshToken: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
const userSelect = { id: true, organizationId: true, email: true, name: true, role: true, active: true } as const;
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(32).toString("hex");
const denied = () => new AuthError(401, "Invalid or expired credentials");

export function authService(db: PrismaClient, secret: string, openRegistrationOrg = "") {
  if (Buffer.byteLength(secret) < 32) throw new Error("JWT_ACCESS_SECRET must contain at least 32 bytes");
  const key = new TextEncoder().encode(secret);
  async function access(userId: string, sessionId: string) {
    return new SignJWT({ sid: sessionId }).setProtectedHeader({ alg: "HS256" }).setSubject(userId)
      .setIssuer("edusphere").setAudience("edusphere-api").setIssuedAt().setExpirationTime("15m").sign(key);
  }
  return {
    async register(input: unknown) {
      const data = registration.parse(input);
      if (!openRegistrationOrg || data.organization !== openRegistrationOrg) throw new AuthError(403, "Registration unavailable");
      const org = await db.organization.findUnique({ where: { slug: data.organization } });
      if (!org) throw new AuthError(403, "Registration unavailable");
      return db.user.create({ data: { organizationId: org.id, email: data.email, name: data.name, passwordHash: await hashPassword(data.password), role: "LEARNER" }, select: userSelect });
    },
    async login(input: unknown) {
      const data = credentials.parse(input);
      const user = await db.user.findFirst({ where: { email: data.email, organization: { slug: data.organization } } });
      const valid = await verifyPassword(data.password, user?.passwordHash ?? null);
      if (!user || !user.active || !valid) throw denied();
      const refreshToken = newToken();
      const session = await db.authSession.create({ data: { userId: user.id, tokenHash: digest(refreshToken), expiresAt: new Date(Date.now() + 7 * 86400000) } });
      return { accessToken: await access(user.id, session.id), refreshToken, expiresIn: 900 };
    },
    async authenticate(token: string) {
      let sub: unknown, sid: unknown;
      try {
        const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"], issuer: "edusphere", audience: "edusphere-api" });
        sub = payload.sub; sid = payload.sid;
      } catch { throw denied(); }
      if (typeof sub !== "string" || typeof sid !== "string") throw denied();
      const session = await db.authSession.findFirst({ where: { id: sid, userId: sub, revokedAt: null, expiresAt: { gt: new Date() }, user: { active: true } }, select: { id: true, user: { select: userSelect } } });
      if (!session) throw denied();
      return { ...session.user, sessionId: session.id };
    },
    async refresh(input: unknown) {
      const { refreshToken } = refreshInput.parse(input);
      const oldHash = digest(refreshToken);
      const replacement = newToken();
      const session = await db.$transaction(async tx => {
        const now = new Date();
        const current = await tx.authSession.findUnique({ where: { tokenHash: oldHash }, include: { user: { select: { active: true } } } });
        if (!current || !current.user.active || current.revokedAt || current.expiresAt <= now) throw denied();
        const changed = await tx.authSession.updateMany({ where: { id: current.id, tokenHash: oldHash, revokedAt: null, expiresAt: { gt: now } }, data: { tokenHash: digest(replacement) } });
        if (changed.count !== 1) throw denied();
        return current;
      });
      return { accessToken: await access(session.userId, session.id), refreshToken: replacement, expiresIn: 900 };
    },
    async logout(sessionId: string, userId: string) {
      await db.authSession.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
    }
  };
}
