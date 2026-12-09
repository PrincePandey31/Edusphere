import type { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { CourseAccessError } from "../courses/service.js";
import { learningService } from "../learning/service.js";
import { propose } from "./planner.js";

const uuid=z.string().uuid();
const createInput=z.object({requestKey:uuid,minutes:z.number().int().min(10).max(120)}).strict();
const empty=z.object({}).strict();
const decisionInput=z.object({approve:z.boolean()}).strict();
const proposalSchema=z.object({version:z.literal("study-plan-v1"),budgetMinutes:z.number().int().min(10).max(120),progress:z.object({percent:z.number().min(0).max(100),contentComplete:z.boolean()}),tools:z.tuple([z.literal("get_progress"),z.literal("list_available_lessons")]),steps:z.array(z.object({lessonId:uuid,title:z.string(),required:z.boolean(),minutes:z.number().int().min(1).max(120)})).max(5)});
const missing=()=>new CourseAccessError(404,"Study plan not found");
const conflict=()=>new CourseAccessError(409,"Study plan state changed; reload the plan");
export function registerAgentRoutes(router:Router,db:PrismaClient) {
  const learning=learningService(db);
  const path="/enrollments/:enrollmentId/agent/runs";
  const limiter=rateLimit({windowMs:60000,limit:40,standardHeaders:"draft-7",legacyHeaders:false,message:{success:false,message:"Study plan request limit reached"}});
  router.use(path,limiter,(_req,res,next)=>{res.setHeader("Cache-Control","no-store");next();});
  function enabled(){if(process.env.AI_ENABLED!=="true" || process.env.AGENT_ENABLED==="false")throw new CourseAccessError(503,"Study plan agent is disabled");}
  router.get(path,async(req,res)=>{
    const enrollmentId=uuid.parse(req.params.enrollmentId);const actor=res.locals.actor;
    await learning.progress(actor,enrollmentId);
    const data=await db.studyPlanRun.findMany({where:{enrollmentId,userId:actor.id,organizationId:actor.organizationId},orderBy:[{createdAt:"desc"},{id:"desc"}],take:20});
    res.json({success:true,data});
  });
  router.post(path,async(req,res)=>{
    const enrollmentId=uuid.parse(req.params.enrollmentId);const actor=res.locals.actor;const input=createInput.parse(req.body);
    await learning.progress(actor,enrollmentId);enabled();
    await db.studyPlanRun.createMany({data:[{enrollmentId,userId:actor.id,organizationId:actor.organizationId,...input}],skipDuplicates:true});
    const data=await db.studyPlanRun.findUniqueOrThrow({where:{enrollmentId_userId_requestKey:{enrollmentId,userId:actor.id,requestKey:input.requestKey}}});
    if(data.minutes!==input.minutes || data.organizationId!==actor.organizationId)throw conflict();
    res.json({success:true,data});
  });
  router.post(`${path}/:runId/advance`,async(req,res)=>{
    const enrollmentId=uuid.parse(req.params.enrollmentId);const id=uuid.parse(req.params.runId);empty.parse(req.body??{});const actor=res.locals.actor;
    const progress=await learning.progress(actor,enrollmentId);enabled();
    const scope={id,enrollmentId,userId:actor.id,organizationId:actor.organizationId};
    const run=await db.studyPlanRun.findFirst({where:scope});if(!run)throw missing();
    if(run.state==="CREATED"){
      const proposal=proposalSchema.parse(propose(progress,run.minutes));
      await db.studyPlanRun.updateMany({where:{...scope,state:"CREATED"},data:{proposal,state:proposal.steps.length?"AWAITING_APPROVAL":"NO_WORK"}});
    }
    const data=await db.studyPlanRun.findFirst({where:scope});if(!data)throw missing();res.json({success:true,data});
  });
  router.post(`${path}/:runId/decision`,async(req,res)=>{
    const enrollmentId=uuid.parse(req.params.enrollmentId);const id=uuid.parse(req.params.runId);const actor=res.locals.actor;const {approve}=decisionInput.parse(req.body);
    const progress=await learning.progress(actor,enrollmentId);if(approve)enabled();
    const scope={id,enrollmentId,userId:actor.id,organizationId:actor.organizationId};
    const run=await db.studyPlanRun.findFirst({where:scope});if(!run)throw missing();
    const target=approve?"APPROVED":"REJECTED";
    if(run.state===target){res.json({success:true,data:run});return;}
    if(run.state!=="AWAITING_APPROVAL")throw conflict();
    const previous=proposalSchema.parse(run.proposal);
    const current=proposalSchema.parse(propose(progress,run.minutes));
    const stale=approve && JSON.stringify(previous)!==JSON.stringify(current);
    const changed=await db.studyPlanRun.updateMany({where:{...scope,state:"AWAITING_APPROVAL"},data:{state:stale?"STALE":target,decidedAt:new Date(),approvedBy:approve&&!stale?actor.id:null}});
    const data=await db.studyPlanRun.findFirst({where:scope});if(!data)throw missing();
    if(!changed.count && data.state!==target)throw conflict();
    res.json({success:true,data});
  });
}
