import { prisma } from "../../config/database.js";
import { hashPassword } from "./password.js";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Demo seed forbidden in production");
  const password = process.env.EDUSPHERE_DEMO_PASSWORD;
  if (!password || password.length < 12 || password.length > 128) throw new Error("Set EDUSPHERE_DEMO_PASSWORD (12-128 characters)");
  const org = await prisma.organization.upsert({ where: { slug: "edusphere-demo" }, update: {}, create: { slug: "edusphere-demo", name: "EduSphere Demo Academy" } });
  const roles = ["LEARNER", "INSTRUCTOR", "AUTHOR", "ASSESSOR", "ADMIN"] as const;
  const passwordHash = await hashPassword(password);
  for (const role of roles) {
    const email = `${role.toLowerCase()}@edusphere.test`;
    await prisma.user.upsert({ where: { organizationId_email: { organizationId: org.id, email } }, update: {}, create: { organizationId: org.id, email, name: `Demo ${role.toLowerCase()}`, passwordHash, role } });
    console.log(`${role}: ${email}`);
  }
}
main().catch(() => { console.error("Demo seed failed"); process.exitCode = 1; }).finally(() => prisma.$disconnect());
