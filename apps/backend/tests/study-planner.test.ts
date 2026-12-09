import { describe,it,expect } from "vitest";
import { propose } from "../src/modules/agent/planner.js";
const progress={percent:25,contentComplete:false,lessons:[{id:"a",title:"Completed",required:true,completed:true,unlocked:true},{id:"b",title:"Next",required:true,completed:false,unlocked:true},{id:"c",title:"Locked",required:true,completed:false,unlocked:false},{id:"d",title:"Optional",required:false,completed:false,unlocked:true}]};
describe("study planner",()=>{
 it("excludes locked and completed lessons",()=>expect(propose(progress,30).steps.map(s=>s.lessonId)).toEqual(["b","d"]));
 it("fits budget exactly",()=>expect(propose(progress,31).steps.reduce((sum,s)=>sum+s.minutes,0)).toBe(31));
 it("prioritizes required work with limited time",()=>expect(propose(progress,10).steps.map(s=>s.lessonId)).toEqual(["b"]));
 it("does not invent work",()=>expect(propose({...progress,lessons:[]},30).steps).toEqual([]));
 it("rejects invalid budgets",()=>{for(const n of [0,121,10.5,NaN])expect(()=>propose(progress,n)).toThrow();});
});
