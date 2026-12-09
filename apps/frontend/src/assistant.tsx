"use client";
import { useState, useRef, useEffect, type FormEvent } from "react";
import type { Call } from "./workspace";

type Result = { answer:string; requestId:string; provider:string; fallback:boolean; sources:{id:string;lessonId:string;title:string;text:string}[] };
type Exchange = { question:string; result:Result };
export function Assistant({call,base}:{call:Call;base:string}) {
  const [question,setQuestion]=useState("");
  const [history,setHistory]=useState<Exchange[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [feedback,setFeedback]=useState<Record<string,boolean>>({});
  const generation=useRef(0);
  useEffect(()=>()=>{generation.current++;},[]);
  async function ask(e:FormEvent<HTMLFormElement>) {
    e.preventDefault(); if(busy || question.trim().length<3)return;
    const text=question.trim();const turn=++generation.current;
    setError("");setBusy(true);
    try {const result=await call<Result>(`${base}/assistant`,{question:text});if(turn===generation.current){setHistory(h=>[...h.slice(-9),{question:text,result}]);setQuestion("");}}
    catch(e){if(turn===generation.current)setError(e instanceof Error?e.message:"Assistant unavailable");}
    finally{if(turn===generation.current)setBusy(false);}
  }
  async function vote(id:string,helpful:boolean){try{await call(`${base}/assistant/feedback`,{requestId:id,helpful});setFeedback(v=>({...v,[id]:helpful}));}catch(e){setError(e instanceof Error?e.message:"Feedback unavailable");}}
  return <section className="panel stack"><p className="eyebrow">Course assistant</p><h2>Ask about your lessons</h2><p className="muted">Answers quote available course material. No access to locked lessons or exam answer keys.</p>
    {history.map(({question,result})=><article className="panel stack" key={result.requestId}><strong>{question}</strong><p className="lesson-text">{result.answer}</p><small>{result.provider==="mock"?"Extractive demo mode":"Model-selected quotation"}{result.fallback?" · provider fallback":""}</small>{result.sources.map(s=><details key={s.id}><summary>Source: {s.title}</summary><p className="lesson-text">{s.text}</p></details>)}<div className="row"><button type="button" className="secondary" aria-pressed={feedback[result.requestId]===true} onClick={()=>vote(result.requestId,true)}>Helpful</button><button type="button" className="secondary" aria-pressed={feedback[result.requestId]===false} onClick={()=>vote(result.requestId,false)}>Not helpful</button></div></article>)}
    <form className="stack" onSubmit={ask}><label>Question<textarea value={question} onChange={e=>setQuestion(e.target.value)} minLength={3} maxLength={500} required/></label><div className="row"><button disabled={busy} type="submit">Ask assistant</button>{busy&&<button type="button" className="secondary" onClick={()=>{generation.current++;setBusy(false);}}>Cancel display</button>}</div></form>{busy&&<p role="status">Searching available lessons and checking evidence…</p>}{error&&<p role="alert" className="error">{error}</p>}</section>;
}
