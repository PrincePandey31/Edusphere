import { randomUUID } from "node:crypto";
import { beforeAll,afterAll,describe,expect,it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAuthRouter } from "../src/modules/auth/routes.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { signature,paymentEvent } from "../src/modules/integrations/contracts.js";
describe.skipIf(process.env.EDUSPHERE_PHASE11_TEST!=="1")("sandbox integrations",()=>{
 let db:PrismaClient;let app:ReturnType<typeof createApp>;let author:string,learner:string,peer:string,courseId:string,lessonId:string,assignmentId:string,enrollmentId:string,checkoutId:string,submissionId:string;
 const base="/api/v1";const password="phase-eleven-test-password";
 const post=(path:string,token:string,body:object={})=>request(app).post(base+path).set("Authorization",`Bearer ${token}`).send(body);
 const get=(path:string,token:string)=>request(app).get(base+path).set("Authorization",`Bearer ${token}`);
 function ok(r:{status:number;body:any},status=200){expect(r.status,JSON.stringify(r.body)).toBe(status);return r.body.data;}
 const hook=(e:ReturnType<typeof paymentEvent.parse>,sig:string)=>request(app).post(base+"/integrations/sandbox/payment-webhook").set("X-Sandbox-Signature",sig).send(e);
 beforeAll(async()=>{
   const url=process.env.DATABASE_URL??"";if(!/\/edusphere_p11_[a-f0-9]{12}$/.test(url))throw new Error("Use isolated Phase 11 database");
   db=new PrismaClient({adapter:new PrismaPg({connectionString:url})});
   const org=await db.organization.create({data:{slug:"phase-eleven",name:"Phase Eleven"}});const other=await db.organization.create({data:{slug:"other",name:"Other"}});const passwordHash=await hashPassword(password);
   for(const [email,role,organizationId] of [["author@test.local","ADMIN",org.id],["learner@test.local","LEARNER",org.id],["peer@test.local","LEARNER",other.id]] as const)await db.user.create({data:{email,name:email,role,organizationId,passwordHash}});
   app=createApp({origin:"http://localhost:3100",databaseCheck:async()=>true,redisCheck:async()=>true,apiRouter:createAuthRouter(db,"phase-eleven-test-secret-at-least-32-bytes")});
   async function login(email:string,organization="phase-eleven"){return ok(await request(app).post(base+"/auth/login").send({email,organization,password})).accessToken as string;}
   author=await login("author@test.local");learner=await login("learner@test.local");peer=await login("peer@test.local","other");
   courseId=ok(await post("/courses",author,{title:"Sandbox Python",slug:"sandbox-python"}),201).id;
   const topicId=ok(await post(`/courses/${courseId}/topics`,author,{title:"Basics",position:1}),201).id;
   lessonId=ok(await post(`/courses/${courseId}/topics/${topicId}/lessons`,author,{title:"Python lists",content:"Lists are mutable.",position:1,required:true}),201).id;
   assignmentId=ok(await post(`/courses/${courseId}/assignments`,author,{title:"Practice Python",instructions:"Write a function",criteria:[{label:"Correctness",maxPoints:10}]}),201).id;
   ok(await post(`/courses/${courseId}/payment-policy`,author,{amountPaise:5000}));ok(await post(`/courses/${courseId}/publish`,author));
 },30000);
 afterAll(async()=>{await db?.$disconnect();});
 it("blocks free enrollment and cross-tenant checkout",async()=>{expect((await post(`/courses/${courseId}/enroll`,learner)).status).toBe(409);expect((await post(`/courses/${courseId}/checkout`,peer,{requestKey:randomUUID()})).status).toBe(404);});
 it("creates one checkout and refuses unauthenticated payment events",async()=>{checkoutId=ok(await post(`/courses/${courseId}/checkout`,learner,{requestKey:randomUUID()})).id;expect(ok(await post(`/courses/${courseId}/checkout`,learner,{requestKey:randomUUID()})).id).toBe(checkoutId);const e=paymentEvent.parse({eventId:randomUUID(),checkoutId,amountPaise:5000,currency:"INR",status:"paid",timestamp:Math.floor(Date.now()/1000)});expect((await hook(e,"bad")).status).toBe(401);expect(await db.enrollment.count({where:{courseId}})).toBe(0);});
 it("enrolls once on signed payment and creates one durable notice",async()=>{const e=paymentEvent.parse({eventId:randomUUID(),checkoutId,amountPaise:5000,currency:"INR",status:"paid",timestamp:Math.floor(Date.now()/1000)});const secret=process.env.SANDBOX_PAYMENT_SECRET!;const invalid={...e,amountPaise:100};expect((await hook(invalid,signature(invalid,secret))).status).toBe(409);const sig=signature(e,secret);const first=ok(await hook(e,sig));enrollmentId=first.enrollmentId;expect(ok(await hook(e,sig)).duplicate).toBe(true);expect(await db.integrationNotice.count({where:{enrollmentId}})).toBe(1);});
 it("protects video metadata and notification history",async()=>{expect((await get(`/enrollments/${enrollmentId}/lessons/${lessonId}/video`,peer)).status).toBe(404);expect(ok(await get(`/enrollments/${enrollmentId}/lessons/${lessonId}/video`,learner)).provider).toBe("mock");expect(ok(await get(`/enrollments/${enrollmentId}/notifications`,learner))).toHaveLength(1);});
 it("stores one private attachment and rejects outsiders",async()=>{ok(await post(`/enrollments/${enrollmentId}/lessons/${lessonId}/complete`,learner));submissionId=ok(await post(`/enrollments/${enrollmentId}/assignments/${assignmentId}/submit`,learner,{content:"def add(a,b): return a+b"})).id;const path=`/enrollments/${enrollmentId}/assignments/${assignmentId}/attachment`;const data={filename:"answer.txt",mime:"text/plain",base64:"aGVsbG8="};const a=ok(await post(path,learner,data));expect(ok(await post(path,learner,data)).id).toBe(a.id);expect((await post(path,peer,data)).status).toBe(404);const download=`/courses/${courseId}/assignments/${assignmentId}/submissions/${submissionId}/attachment`;expect((await get(download,peer)).status).toBe(404);expect((await get(download,author)).status).toBe(200);});
 it("exports an authorized calendar invitation",async()=>{const path=`/enrollments/${enrollmentId}/calendar`;const body={start:new Date(Date.now()+86400000).toISOString(),minutes:30};expect((await post(path,peer,body)).status).toBe(404);expect((await post(path,learner,body)).status).toBe(200);});
});

