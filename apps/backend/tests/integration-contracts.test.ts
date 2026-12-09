import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { signature,verifyEvent,paymentEvent,decodeAttachment,calendarText } from "../src/modules/integrations/contracts.js";
const secret="phase-eleven-test-secret-not-for-production";
const event=paymentEvent.parse({eventId:randomUUID(),checkoutId:randomUUID(),amountPaise:5000,currency:"INR",status:"paid",timestamp:1000});
describe("sandbox contracts",()=>{
 it("accepts a correctly signed event",()=>expect(verifyEvent(event,signature(event,secret),secret,1000)).toBe(true));
 it("rejects tampered amounts",()=>expect(verifyEvent({...event,amountPaise:100},signature(event,secret),secret,1000)).toBe(false));
 it("rejects expired events and invalid signatures",()=>{expect(verifyEvent(event,signature(event,secret),secret,1301)).toBe(false);expect(verifyEvent(event,"bad",secret,1000)).toBe(false);});
 it("rejects unrecognized event fields",()=>expect(paymentEvent.safeParse({...event,extra:true}).success).toBe(false));
 it("decodes and hashes text attachments",()=>expect(decodeAttachment({filename:"notes.txt",mime:"text/plain",base64:"aGVsbG8="}).sha256).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"));
 it("rejects path traversal and mismatched PDF",()=>{expect(()=>decodeAttachment({filename:"../test.txt",mime:"text/plain",base64:"aGVsbG8="})).toThrow();expect(()=>decodeAttachment({filename:"test.pdf",mime:"application/pdf",base64:"aGVsbG8="})).toThrow();});
 it("escapes calendar text and uses UTC",()=>{const text=calendarText("abc","One\nEND:VEVENT",new Date("2026-12-10T10:00:00Z"),30);expect(text).toContain("DTEND:20261210T103000Z");expect(text).toContain("SUMMARY:One\\nEND:VEVENT");});
});
