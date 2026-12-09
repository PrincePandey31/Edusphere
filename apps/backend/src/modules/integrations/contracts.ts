import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const paymentEvent = z.object({eventId:z.string().uuid(),checkoutId:z.string().uuid(),amountPaise:z.number().int().min(100).max(1000000),currency:z.literal("INR"),status:z.literal("paid"),timestamp:z.number().int().positive()}).strict();
export type PaymentEvent=z.infer<typeof paymentEvent>;
export function signature(event:PaymentEvent,secret:string){
  return createHmac("sha256",secret).update([event.eventId,event.checkoutId,event.amountPaise,event.currency,event.status,event.timestamp].join(".")).digest("hex");
}
export function verifyEvent(event:PaymentEvent,provided:string,secret:string,now=Math.floor(Date.now()/1000)){
  return secret.length>=32 && Math.abs(now-event.timestamp)<=300 && /^[a-f0-9]{64}$/.test(provided) && timingSafeEqual(Buffer.from(provided,"hex"),Buffer.from(signature(event,secret),"hex"));
}
export const attachmentInput=z.object({filename:z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9 ._-]{0,99}$/),mime:z.enum(["text/plain","application/pdf"]),base64:z.string().min(4).max(699052).regex(/^[A-Za-z0-9+/]+={0,2}$/)}).strict();
export function decodeAttachment(input:unknown){
  const data=attachmentInput.parse(input);const content=Buffer.from(data.base64,"base64");
  if(content.length===0||content.length>524288||content.toString("base64")!==data.base64)throw new Error("Invalid attachment encoding or size");
  if(data.mime==="application/pdf"&&(!data.filename.toLowerCase().endsWith(".pdf")||content.subarray(0,5).toString()!=="%PDF-"))throw new Error("Invalid PDF");
  if(data.mime==="text/plain"&&(!data.filename.toLowerCase().endsWith(".txt")||content.includes(0)))throw new Error("Invalid text file");
  return {filename:data.filename,mime:data.mime,content,sha256:createHash("sha256").update(content).digest("hex")};
}
export function calendarText(id:string,title:string,start:Date,minutes:number){
  const stamp=(d:Date)=>d.toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
  const safe=title.replace(/\\/g,"\\\\").replace(/[\r\n]+/g,"\\n").replace(/[,;]/g,m=>"\\"+m);
  return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//EduSphere//Study Session//EN","BEGIN:VEVENT",`UID:${id}@edusphere.test`,`DTSTAMP:${stamp(new Date())}`,`DTSTART:${stamp(start)}`,`DTEND:${stamp(new Date(start.getTime()+minutes*60000))}`,`SUMMARY:${safe}`,"END:VEVENT","END:VCALENDAR",""].join("\r\n");
}
