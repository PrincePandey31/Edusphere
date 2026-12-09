import { beforeAll, afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAuthRouter } from "../src/modules/auth/routes.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const enabled = process.env.EDUSPHERE_PHASE9_TEST === "1";
describe.skipIf(!enabled)("grounded learning assistant", () => {
  let db: PrismaClient;
  let app: ReturnType<typeof createApp>;
  let learner: string, peer: string, outsider: string, enrollment: string, first: string, second: string;
  const base = "/api/v1";
  const password="phase-nine-test-password";
  const post = (path:string, token:string, data:object={})=>request(app).post(base+path).set("Authorization",`Bearer ${token}`).send(data);
  function ok(r:{status:number;body:any},status=200){expect(r.status,JSON.stringify(r.body)).toBe(status);return r.body.data;}
  const ask=(token:string,question:string)=>post(`/enrollments/${enrollment}/assistant`,token,{question});
  beforeAll(async()=>{
    const url=process.env.DATABASE_URL??"";
    if(!/\/edusphere_p9_[a-f0-9]{12}$/.test(url))throw new Error("Use isolated Phase 9 database");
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
  it("requires login",async()=>{expect((await request(app).post(`${base}/enrollments/${enrollment}/assistant`).send({question:"Python lists"})).status).toBe(401);});
  it("rejects other learners and tenants",async()=>{expect((await ask(peer,"Python lists")).status).toBe(404);expect((await ask(outsider,"Python lists")).status).toBe(404);});
  it("returns grounded evidence for unlocked lessons",async()=>{const r=ok(await ask(learner,"Python lists"));expect(r.sources[0].lessonId).toBe(first);expect(r.answer).toContain("mutable");expect(r.provider).toBe("mock");},15000);
  it("never returns locked lesson sources",async()=>{const r=ok(await ask(learner,"Jupiter astronomy"));expect(r.sources).toEqual([]);expect(r.answer).not.toContain("gas giant");},15000);
  it("retrieves newly unlocked lessons and records feedback",async()=>{ok(await post(`/enrollments/${enrollment}/lessons/${first}/complete`,learner));const r=ok(await ask(learner,"Jupiter astronomy"));expect(r.sources[0].lessonId).toBe(second);expect((await post(`/enrollments/${enrollment}/assistant/feedback`,peer,{requestId:r.requestId,helpful:true})).status).toBe(404);ok(await post(`/enrollments/${enrollment}/assistant/feedback`,learner,{requestId:r.requestId,helpful:true}));expect((await db.aiRequest.findUnique({where:{id:r.requestId}}))?.feedback).toBe(true);},15000);
  it("disables AI without disabling core learning",async()=>{const old=process.env.AI_ENABLED;process.env.AI_ENABLED="false";try{expect((await ask(learner,"Python lists")).status).toBe(503);expect((await request(app).get(`${base}/enrollments/${enrollment}/progress`).set("Authorization",`Bearer ${learner}`)).status).toBe(200);}finally{process.env.AI_ENABLED=old;}});
});
