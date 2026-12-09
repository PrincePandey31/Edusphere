import { beforeAll, afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAuthRouter } from "../src/modules/auth/routes.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

import { createServer, type Server } from "node:http";
import { createHash, randomUUID } from "node:crypto";

const enabled = process.env.EDUSPHERE_PHASE16_TEST === "1";
describe.skipIf(!enabled)("isolated LMS incident recovery", () => {
  let db: PrismaClient;
  let app: ReturnType<typeof createApp>;
  let server: Server | undefined;
  let mode: "outage" | "corrupt" | "healthy" = "outage";
  let learner: string, peer: string, outsider: string, enrollment: string, first: string, second: string;
  const envKeys = ["ANALYTICS_SERVICE_URL", "ANALYTICS_INTERNAL_TOKEN", "AI_ENABLED", "AI_PROVIDER", "AGENT_ENABLED"] as const;
  const original = Object.fromEntries(envKeys.map(k=>[k,process.env[k]]));
  const base = "/api/v1";
  const password = "phase-sixteen-fixture-password";
  const post = (path:string, token:string, data:object={})=>request(app).post(base+path).set("Authorization",`Bearer ${token}`).send(data);
  function ok(r:{status:number;body:any},status=200){expect(r.status,JSON.stringify(r.body)).toBe(status);return r.body.data;}
  const ask = (token=learner)=>post(`/enrollments/${enrollment}/assistant`,token,{question:"Python lists"});
  const progress = ()=>request(app).get(`${base}/enrollments/${enrollment}/progress`).set("Authorization",`Bearer ${learner}`);
  const agentPath = ()=>`/enrollments/${enrollment}/agent/runs`;
  async function snapshot(){
    return {
      lessons: await db.lessonProgress.findMany({where:{enrollmentId:enrollment},orderBy:{id:"asc"}}),
      attempts: await db.attempt.count({where:{enrollmentId:enrollment}}),
      certificates: await db.certificate.count({where:{enrollmentId:enrollment}}),
      status: (await db.enrollment.findUniqueOrThrow({where:{id:enrollment}})).status
    };
  }
  async function checkFailure(){
    const before = await snapshot();
    const count = await db.aiRequest.count({where:{enrollmentId:enrollment,outcome:"error"}});
    const r = await ask();
    expect(r.status).toBe(503);
    expect(r.body.success).toBe(false);
    expect(r.body.message).toContain("unavailable");
    expect(r.body).not.toHaveProperty("stack");
    const events = await db.aiRequest.findMany({where:{enrollmentId:enrollment,outcome:"error"}});
    expect(events).toHaveLength(count+1);
    expect(events.every(e=>e.latencyMs>=0)).toBe(true);
    expect((await progress()).status).toBe(200);
    expect(await snapshot()).toEqual(before);
    console.info(JSON.stringify({scenario:mode,httpStatus:r.status,correlationId:r.headers["x-request-id"]??null,errorAuditCount:events.length}));
  }
  beforeAll(async()=>{
    const url=process.env.DATABASE_URL??"";
    if(!/^postgresql:\/\/edusphere:edusphere_dev_password@127\.0\.0\.1:5442\/edusphere_p16_[a-f0-9]{12}$/.test(url))throw new Error("Use isolated Phase 16 database");
    server = createServer(async (req, res) => {
      try {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const body = JSON.parse(raw);
        res.setHeader("Content-Type", "application/json");
        if (req.headers["x-internal-token"] !== "phase16-local-fixture-token") {
          res.writeHead(401).end("{}"); return;
        }
        if (mode === "outage") { res.writeHead(503).end("{}"); return; }
        if (req.url === "/v1/ai/index") {
          const doc = body.documents[0];
          if (!doc) { res.writeHead(400).end("{}"); return; }
          const vec = [1, ...Array(127).fill(0)];
          const text = doc.content;
          const lessonId = mode === "corrupt" ? second : doc.lessonId;
          res.end(JSON.stringify({version:"hash-128-v1",query:vec,chunks:[{
            id:createHash("sha256").update(lessonId+text).digest("hex"),
            lessonId,title:doc.title,text,embedding:vec
          }]})); return;
        }
        if (req.url === "/v1/ai/answer") {
          const source = body.sources[0];
          res.end(JSON.stringify({answer:source?.text ?? "I could not find relevant evidence in your available lessons.",sourceIds:source?[source.id]:[],provider:"mock",fallback:false,promptVersion:"learning-assistant-v1"})); return;
        }
        res.writeHead(404).end("{}");
      } catch { res.writeHead(500).end("{}"); }
    });
    await new Promise<void>((resolve, reject) => {
      server!.once("error", reject);
      server!.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Fixture bind failed");
    process.env.ANALYTICS_SERVICE_URL = `http://127.0.0.1:${address.port}`;
    process.env.ANALYTICS_INTERNAL_TOKEN = "phase16-local-fixture-token";
    process.env.AI_ENABLED = "true";
    process.env.AI_PROVIDER = "mock";
    process.env.AGENT_ENABLED = "true";
    db=new PrismaClient({adapter:new PrismaPg({connectionString:url})});
    const org=await db.organization.create({data:{slug:"phase-nine",name:"Phase Nine"}});
    const other=await db.organization.create({data:{slug:"outside",name:"Outside"}});
    const passwordHash=await hashPassword(password);
    for(const [email,role,organizationId] of [["author@test.local","AUTHOR",org.id],["learner@test.local","LEARNER",org.id],["peer@test.local","LEARNER",org.id],["outside@test.local","LEARNER",other.id]] as const)await db.user.create({data:{email,name:email,role,organizationId,passwordHash}});
    app=createApp({origin:"http://localhost:3100",databaseCheck:async()=>true,redisCheck:async()=>true,apiRouter:createAuthRouter(db,"phase-nine-test-secret-at-least-32-bytes")});
    async function login(email:string,organization="phase-nine"){return ok(await request(app).post(base+"/auth/login").send({email,organization,password})).accessToken as string;}
    const author=await login("author@test.local"); learner=await login("learner@test.local"); peer=await login("peer@test.local"); outsider=await login("outside@test.local","outside");
    const c=ok(await post("/courses",author,{title:"Python basics",slug:"python-basics"}),201);
    const t=ok(await post(`/courses/${c.id}/topics`,author,{title:"Basics",position:1}),201);
    first=ok(await post(`/courses/${c.id}/topics/${t.id}/lessons`,author,{title:"Python lists",content:"Python lists are mutable collections.",position:1,required:true}),201).id;
    second=ok(await post(`/courses/${c.id}/topics/${t.id}/lessons`,author,{title:"Astronomy",content:"Jupiter is a gas giant planet.",position:2,required:true}),201).id;
    ok(await post(`/courses/${c.id}/publish`,author));
    enrollment=ok(await post(`/courses/${c.id}/enroll`,learner)).id;
  },30000);
  afterAll(async()=>{
    try { await db?.$disconnect(); }
    finally {
      if(server?.listening) await new Promise<void>(resolve=>server!.close(()=>resolve()));
      for(const k of envKeys){if(original[k]===undefined) delete process.env[k];else process.env[k]=original[k];}
    }
  });
  it("detects an analytics outage, records audit metadata and preserves learning",async()=>{
    mode="outage";
    await checkFailure();
  },15000);
  it("rejects a corrupt retrieval result targeting a locked lesson",async()=>{
    mode="corrupt";
    await checkFailure();
    expect(await db.aiRequest.count({where:{enrollmentId:enrollment,outcome:"grounded"}})).toBe(0);
  },15000);
  it("contains agent actions while keeping progress available; resumes with explicit approval",async()=>{
    const before=await snapshot();
    const input={requestKey:randomUUID(),minutes:30};
    const run=ok(await post(agentPath(),learner,input));
    const path=`${agentPath()}/${run.id}`;
    expect(ok(await post(`${path}/advance`,learner)).state).toBe("AWAITING_APPROVAL");
    process.env.AI_ENABLED="false";
    process.env.AGENT_ENABLED="false";
    try {
      expect((await ask()).status).toBe(503);
      expect((await post(`${path}/decision`,learner,{approve:true})).status).toBe(503);
      expect((await post(agentPath(),learner,{requestKey:randomUUID(),minutes:30})).status).toBe(503);
      const pending=await db.studyPlanRun.findUniqueOrThrow({where:{id:run.id}});
      expect(pending.state).toBe("AWAITING_APPROVAL");
      expect(pending.approvedBy).toBeNull();
      expect((await progress()).status).toBe(200);
    } finally {process.env.AI_ENABLED="true";process.env.AGENT_ENABLED="true";}
    expect((await post(`${path}/decision`,peer,{approve:true})).status).toBe(404);
    expect(ok(await post(`${path}/decision`,learner,{approve:true})).state).toBe("APPROVED");
    expect(ok(await post(agentPath(),learner,input)).id).toBe(run.id);
    expect(await db.studyPlanRun.count({where:{enrollmentId:enrollment}})).toBe(1);
    expect(await snapshot()).toEqual(before);
  },15000);
  it("recovers grounded answers without exposing locked lessons or changing grades",async()=>{
    mode="healthy";
    const before=await snapshot();
    const r=ok(await ask());
    expect(r.sources.map((s:{lessonId:string})=>s.lessonId)).toEqual([first]);
    expect(r.answer).toContain("mutable");
    expect(r.provider).toBe("mock");
    const event=await db.aiRequest.findUniqueOrThrow({where:{id:r.requestId}});
    expect(event.outcome).toBe("grounded");
    expect(await snapshot()).toEqual(before);
    console.info(JSON.stringify({scenario:"recovery",auditRequestId:event.id,outcome:event.outcome,latencyMs:event.latencyMs}));
  },15000);
});

