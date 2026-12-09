import { Queue, Worker } from "bullmq";
import { env } from "../../config/env.js";
import { prisma } from "../../config/database.js";

const url=new URL(env.REDIS_URL);
const connection={host:url.hostname,port:Number(url.port||6379),username:url.username?decodeURIComponent(url.username):undefined,password:url.password?decodeURIComponent(url.password):undefined,db:Number(url.pathname.slice(1)||0),...(url.protocol==="rediss:"?{tls:{}}:{})};
const name="edusphere-enrollment-notices";
const queue=new Queue<{noticeId:string}>(name,{connection:{...connection,maxRetriesPerRequest:1}});
const worker=new Worker<{noticeId:string}>(name,async job=>{
  const notice=await prisma.integrationNotice.findUnique({where:{id:job.data.noticeId}});
  if(!notice||notice.state==="SENT")return;
  try{
    if(process.env.MOCK_EMAIL_FAIL==="true")throw new Error("Simulated email failure");
    // The database is the mock email inbox; no real email is sent.
    await prisma.integrationNotice.updateMany({where:{id:notice.id,state:"PENDING"},data:{state:"SENT",sentAt:new Date()}});
  }catch(err){
    if(job.attemptsMade+1>=(job.opts.attempts??1))await prisma.integrationNotice.updateMany({where:{id:notice.id,state:"PENDING"},data:{state:"FAILED"}});
    throw err;
  }
},{connection:{...connection,maxRetriesPerRequest:null},concurrency:2});
worker.on("error",()=>console.error("Notice worker unavailable"));
queue.on("error",()=>console.error("Notice queue unavailable"));
let busy=false;let stopping=false;
async function publish(){
  if(busy||stopping)return;busy=true;
  try{
    const pending=await prisma.integrationNotice.findMany({where:{state:"PENDING"},orderBy:{createdAt:"asc"},take:100});
    for(const item of pending){
      const existing=await queue.getJob(item.id);
      if(existing&&await existing.getState()==="failed"){
        await prisma.integrationNotice.updateMany({where:{id:item.id,state:"PENDING"},data:{state:"FAILED"}});continue;
      }
      await queue.add("enrollment-confirmation",{noticeId:item.id},{jobId:item.id,attempts:3,backoff:{type:"exponential",delay:1000},removeOnComplete:true,removeOnFail:false});
    }
  }catch{console.error("Notice publishing unavailable; retrying");}finally{busy=false;}
}
async function retryFailed(){
  const failed=await prisma.integrationNotice.findMany({where:{state:"FAILED"},take:100});
  for(const notice of failed){
    const job=await queue.getJob(notice.id);if(job&&await job.getState()==="failed")await job.remove();
    await prisma.integrationNotice.updateMany({where:{id:notice.id,state:"FAILED"},data:{state:"PENDING"}});
  }
  console.log(`Recovered ${failed.length} failed mock notices`);
}
if(process.argv.includes("--retry-failed"))await retryFailed();
const timer=setInterval(()=>void publish(),3000);void publish();
console.log("EduSphere sandbox notice worker started");
async function shutdown(){if(stopping)return;stopping=true;clearInterval(timer);while(busy)await new Promise(r=>setTimeout(r,50));await worker.close();await queue.close();await prisma.$disconnect();}
process.on("SIGINT",()=>void shutdown());process.on("SIGTERM",()=>void shutdown());
