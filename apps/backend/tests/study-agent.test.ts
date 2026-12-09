import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAuthRouter } from "../src/modules/auth/routes.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const enabled = process.env.EDUSPHERE_PHASE10_TEST === "1";
describe.skipIf(!enabled)("study plan agent", () => {
  let db: PrismaClient;
  let app: ReturnType<typeof createApp>;
  let learner: string, peer: string, outsider: string, enrollment: string, first: string, second: string;
  const base = "/api/v1";
  const password="phase-nine-test-password";
  const post = (path:string, token:string, data:object={})=>request(app).post(base+path).set("Authorization",`Bearer ${token}`).send(data);
  function ok(r:{status:number;body:any},status=200){expect(r.status,JSON.stringify(r.body)).toBe(status);return r.body.data;}
  const path=()=>`/enrollments/${enrollment}/agent/runs`;
  const key=()=>randomUUID();
  const create=async(minutes=30)=>ok(await post(path(),learner,{requestKey:key(),minutes}));
  beforeAll(async()=>{
    const url=process.env.DATABASE_URL??"";
    if(!/\/edusphere_p10_[a-f0-9]{12}$/.test(url))throw new Error("Use isolated Phase 10 database");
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
  afterAll(async()=>{await db?.$disconnect();});
  it("requires authentication and rejects other users",async()=>{expect((await request(app).post(base+path()).send({requestKey:key(),minutes:30})).status).toBe(401);for(const token of [peer,outsider])expect((await post(path(),token,{requestKey:key(),minutes:30})).status).toBe(404);});
  it("creates one checkpoint for repeated requests",async()=>{const input={requestKey:key(),minutes:30};const a=ok(await post(path(),learner,input));const b=ok(await post(path(),learner,input));expect(a.id).toBe(b.id);expect(a.state).toBe("CREATED");expect((await post(path(),learner,{...input,minutes:40})).status).toBe(409);});
  it("requires explicit approval and prevents locked lesson access",async()=>{const run=await create();expect((await post(`${path()}/${run.id}/decision`,learner,{approve:true})).status).toBe(409);const p=ok(await post(`${path()}/${run.id}/advance`,learner));expect(p.state).toBe("AWAITING_APPROVAL");expect(p.proposal.steps.map((x:{lessonId:string})=>x.lessonId)).toEqual([first]);expect(p.approvedBy).toBeNull();const a=ok(await post(`${path()}/${run.id}/decision`,learner,{approve:true}));expect(a.state).toBe("APPROVED");expect(a.approvedBy).toBeTruthy();const b=ok(await post(`${path()}/${run.id}/decision`,learner,{approve:true}));expect(b.decidedAt).toBe(a.decidedAt);});
  it("rejects a proposal and cannot approve it afterward",async()=>{const run=await create();ok(await post(`${path()}/${run.id}/advance`,learner));expect(ok(await post(`${path()}/${run.id}/decision`,learner,{approve:false})).state).toBe("REJECTED");expect((await post(`${path()}/${run.id}/decision`,learner,{approve:true})).status).toBe(409);});
  it("rejects stale proposals after progress changes",async()=>{const run=await create();ok(await post(`${path()}/${run.id}/advance`,learner));ok(await post(`/enrollments/${enrollment}/lessons/${first}/complete`,learner));expect(ok(await post(`${path()}/${run.id}/decision`,learner,{approve:true})).state).toBe("STALE");const next=await create();expect(ok(await post(`${path()}/${next.id}/advance`,learner)).proposal.steps[0].lessonId).toBe(second);});
  it("disables new agent work without disabling core progress",async()=>{const old=process.env.AGENT_ENABLED;process.env.AGENT_ENABLED="false";try{expect((await post(path(),learner,{requestKey:key(),minutes:30})).status).toBe(503);expect((await request(app).get(`${base}/enrollments/${enrollment}/progress`).set("Authorization",`Bearer ${learner}`)).status).toBe(200);}finally{if(old===undefined)delete process.env.AGENT_ENABLED;else process.env.AGENT_ENABLED=old;}});
});
