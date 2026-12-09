import type { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { CourseAccessError } from "../courses/service.js";
import { learningService } from "../learning/service.js";
import { paymentEvent, verifyEvent, decodeAttachment, calendarText } from "./contracts.js";

const uuid=z.string().uuid();
const missing=()=>new CourseAccessError(404,"Integration resource not found");
const conflict=(message:string)=>new CourseAccessError(409,message);
const forbidden=()=>new CourseAccessError(403,"Access denied");
export function registerIntegrationRoutes(router:Router,db:PrismaClient){
  const learning=learningService(db);
  const limit=rateLimit({windowMs:60000,limit:60,standardHeaders:"draft-7",legacyHeaders:false,message:{success:false,message:"Integration rate limit reached"}});
  function sandboxEnabled(){if(process.env.SANDBOX_PAYMENTS_ENABLED!=="true")throw new CourseAccessError(503,"Sandbox payments disabled");}
  router.post("/courses/:courseId/payment-policy",limit,async(req,res)=>{
    sandboxEnabled();
    const courseId=uuid.parse(req.params.courseId);const actor=res.locals.actor;
    const {amountPaise}=z.object({amountPaise:z.number().int().min(100).max(1000000)}).strict().parse(req.body);
    const data=await db.$transaction(async tx=>{
      if(!["ADMIN","AUTHOR","INSTRUCTOR"].includes(actor.role))throw forbidden();
      await tx.$queryRaw`SELECT id FROM courses WHERE id=${courseId} AND "organizationId"=${actor.organizationId} FOR UPDATE`;
      const course=await tx.course.findFirst({where:{id:courseId,organizationId:actor.organizationId,...(actor.role==="ADMIN"?{}:{ownerId:actor.id})}});
      if(!course)throw missing();if(course.status!=="DRAFT")throw conflict("Price can only be set on a draft course");
      return tx.coursePaymentPolicy.upsert({where:{courseId},create:{courseId,amountPaise},update:{amountPaise}});
    });res.json({success:true,data});
  });
  router.get("/courses/:courseId/payment-policy",limit,async(req,res)=>{
    const courseId=uuid.parse(req.params.courseId);const actor=res.locals.actor;
    const course=await db.course.findFirst({where:{id:courseId,organizationId:actor.organizationId,OR:[{status:"PUBLISHED"},...(actor.role==="ADMIN"?[{}]:[{ownerId:actor.id}])]}});
    if(!course)throw missing();const policy=await db.coursePaymentPolicy.findUnique({where:{courseId}});res.json({success:true,data:{sandbox:true,amountPaise:policy?.amountPaise??0,currency:"INR"}});
  });
  router.post("/courses/:courseId/checkout",limit,async(req,res)=>{
    sandboxEnabled();
    const courseId=uuid.parse(req.params.courseId);const actor=res.locals.actor;const {requestKey}=z.object({requestKey:uuid}).strict().parse(req.body);
    if(actor.role!=="LEARNER")throw forbidden();
    if((process.env.SANDBOX_PAYMENT_SECRET??"").length<32)throw new CourseAccessError(503,"Sandbox payments unavailable");
    const data=await db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM courses WHERE id=${courseId} AND "organizationId"=${actor.organizationId} FOR UPDATE`;
      const course=await tx.course.findFirst({where:{id:courseId,organizationId:actor.organizationId,status:"PUBLISHED"}});if(!course)throw missing();
      const policy=await tx.coursePaymentPolicy.findUnique({where:{courseId}});if(!policy)throw conflict("Course is free");
      const existing=await tx.sandboxCheckout.findFirst({where:{courseId,learnerId:actor.id}});if(existing)return existing;
      if(await tx.enrollment.findUnique({where:{courseId_learnerId:{courseId,learnerId:actor.id}}}))throw conflict("Already enrolled");
      return tx.sandboxCheckout.create({data:{courseId,learnerId:actor.id,organizationId:actor.organizationId,amountPaise:policy.amountPaise,requestKey}});
    });res.json({success:true,data:{...data,sandbox:true}});
  });
  router.post("/integrations/sandbox/payment-webhook",limit,async(req,res)=>{
    sandboxEnabled();
    const event=paymentEvent.parse(req.body);const secret=process.env.SANDBOX_PAYMENT_SECRET??"";
    if(!verifyEvent(event,req.get("x-sandbox-signature")??"",secret))throw new CourseAccessError(401,"Invalid sandbox signature");
    const data=await db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM sandbox_checkouts WHERE id=${event.checkoutId} FOR UPDATE`;
      const checkout=await tx.sandboxCheckout.findUnique({where:{id:event.checkoutId},include:{course:true,learner:true}});if(!checkout)throw missing();
      if(checkout.amountPaise!==event.amountPaise)throw conflict("Payment amount mismatch");
      if(checkout.state==="PAID"){
        if(checkout.eventId!==event.eventId)throw conflict("Checkout already paid");
        const enrollment=await tx.enrollment.findUniqueOrThrow({where:{courseId_learnerId:{courseId:checkout.courseId,learnerId:checkout.learnerId}}});return {enrollmentId:enrollment.id,duplicate:true};
      }
      if(checkout.course.status!=="PUBLISHED"||!checkout.learner.active||checkout.learner.role!=="LEARNER")throw conflict("Checkout is no longer eligible");
      const existing=await tx.enrollment.findUnique({where:{courseId_learnerId:{courseId:checkout.courseId,learnerId:checkout.learnerId}}});if(existing)throw conflict("Already enrolled");
      const enrollment=await tx.enrollment.create({data:{courseId:checkout.courseId,organizationId:checkout.organizationId,learnerId:checkout.learnerId}});
      await tx.integrationNotice.create({data:{enrollmentId:enrollment.id}});
      await tx.sandboxCheckout.update({where:{id:checkout.id},data:{state:"PAID",eventId:event.eventId}});
      return {enrollmentId:enrollment.id,duplicate:false};
    });res.json({success:true,data});
  });
  router.get("/enrollments/:enrollmentId/notifications",limit,async(req,res)=>{
    const id=uuid.parse(req.params.enrollmentId);await learning.progress(res.locals.actor,id);
    const data=await db.integrationNotice.findMany({where:{enrollmentId:id},select:{id:true,state:true,createdAt:true,sentAt:true}});res.json({success:true,data});
  });
  router.get("/enrollments/:enrollmentId/lessons/:lessonId/video",limit,async(req,res)=>{
    const lesson=await learning.lesson(res.locals.actor,uuid.parse(req.params.enrollmentId),uuid.parse(req.params.lessonId));
    res.setHeader("Cache-Control","no-store");res.json({success:true,data:{provider:"mock",lessonId:lesson.id,title:lesson.title,playbackAvailable:false,message:"Mock video integration; no hosted video configured"}});
  });
  router.post("/enrollments/:enrollmentId/calendar",limit,async(req,res)=>{
    const id=uuid.parse(req.params.enrollmentId);await learning.progress(res.locals.actor,id);
    const {start,minutes}=z.object({start:z.iso.datetime({offset:true}),minutes:z.number().int().min(10).max(120)}).strict().parse(req.body);
    const date=new Date(start);if(!Number.isFinite(date.getTime())||date.getTime()<Date.now()||date.getTime()>Date.now()+365*86400000)throw new CourseAccessError(400,"Invalid study session date");
    res.setHeader("Cache-Control","no-store");res.type("text/calendar").attachment("study-session.ics").send(calendarText(randomUUID(),"EduSphere study session",date,minutes));
  });
  router.post("/enrollments/:enrollmentId/assignments/:assignmentId/attachment",limit,async(req,res)=>{
    const enrollmentId=uuid.parse(req.params.enrollmentId);const assignmentId=uuid.parse(req.params.assignmentId);const actor=res.locals.actor;
    await learning.progress(actor,enrollmentId);let input:ReturnType<typeof decodeAttachment>;
    try{input=decodeAttachment(req.body);}catch{throw new CourseAccessError(400,"Invalid attachment: use a PDF or TXT file up to 512 KiB");}
    const data=await db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM enrollments WHERE id=${enrollmentId} AND "learnerId"=${actor.id} AND "organizationId"=${actor.organizationId} FOR UPDATE`;
      const enrollment=await tx.enrollment.findFirst({where:{id:enrollmentId,learnerId:actor.id,organizationId:actor.organizationId,status:"ACTIVE",course:{status:"PUBLISHED"}}});if(!enrollment)throw missing();
      const submission=await tx.submission.findFirst({where:{enrollmentId,assignmentId,courseId:enrollment.courseId},include:{assignment:true}});if(!submission)throw missing();
      const previous=await tx.submissionAttachment.findUnique({where:{submissionId:submission.id},select:{id:true,filename:true,mime:true,sha256:true}});
      if(previous){if(previous.sha256===input.sha256&&previous.filename===input.filename&&previous.mime===input.mime)return previous;throw conflict("Attachment already submitted");}
      if(submission.status!=="SUBMITTED"||(submission.assignment.deadline&&submission.assignment.deadline<=new Date()))throw conflict("Submission is closed");
      return tx.submissionAttachment.create({data:{submissionId:submission.id,...input,content:new Uint8Array(input.content)},select:{id:true,filename:true,mime:true,sha256:true}});
    });res.json({success:true,data});
  });
  router.get("/courses/:courseId/assignments/:assignmentId/submissions/:submissionId/attachment",limit,async(req,res)=>{
    const actor=res.locals.actor;const courseId=uuid.parse(req.params.courseId);const assignmentId=uuid.parse(req.params.assignmentId);const submissionId=uuid.parse(req.params.submissionId);
    const course=await db.course.findFirst({where:{id:courseId,organizationId:actor.organizationId,status:"PUBLISHED"}});if(!course)throw missing();
    const staff=["ADMIN","ASSESSOR"].includes(actor.role)||(actor.role==="INSTRUCTOR"&&course.ownerId===actor.id);
    const submission=await db.submission.findFirst({where:{id:submissionId,courseId,assignmentId,...(staff?{}:{enrollment:{learnerId:actor.id,organizationId:actor.organizationId,status:{in:["ACTIVE","COMPLETED"]}}})}});if(!submission)throw missing();
    const file=await db.submissionAttachment.findUnique({where:{submissionId}});if(!file)throw missing();
    res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.attachment(file.filename).type("application/octet-stream").send(Buffer.from(file.content));
  });
}
