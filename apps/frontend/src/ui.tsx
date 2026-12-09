"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { loginSchema } from "./api";
export function ErrorText({ error }: { error: unknown }) { return error ? <p role="alert" className="error">{error instanceof Error ? error.message : "Something went wrong."}</p> : null; }
export function Field({ name, label, type = "text", required = true, value, min, max }: { name: string; label: string; type?: string; required?: boolean; value?: string | number; min?: number; max?: number }) { return <label>{label}<input name={name} type={type} required={required} defaultValue={value} min={min} max={max}/></label>; }
export function Area({ name, label }: { name: string; label: string }) { return <label>{label}<textarea name={name} required/></label>; }
export function Form({ children, submit, action }: { children?: ReactNode; submit: string; action: (data: FormData) => Promise<unknown> }) {
  const [busy,setBusy] = useState(false); const [error,setError] = useState<unknown>(null); const [done,setDone] = useState(false);
  async function onSubmit(e: FormEvent<HTMLFormElement>) { e.preventDefault(); if(busy)return; const form=e.currentTarget; const data=new FormData(form); setBusy(true);setError(null);setDone(false);try {await action(data);setDone(true);} catch(e){setError(e);}finally{setBusy(false);} }
  return <form className="stack" onSubmit={onSubmit}>{children}<ErrorText error={error}/>{done&&<p role="status" className="success">Saved successfully.</p>}<button disabled={busy} type="submit">{busy?"Workingâ€¦":submit}</button></form>;
}
export const val = (data: FormData, key: string) => String(data.get(key) ?? "");
export const num = (data: FormData,key:string) => Number(val(data,key));
export function Login({ login, register }: {login:(body:unknown)=>Promise<unknown>;register:(body:unknown)=>Promise<unknown>}) {
 const [mode,setMode]=useState(false);
 return <main className="login"><section className="login-story"><div className="brand">Edu<b>Sphere</b></div><h1>Learn with purpose.<br/>Grow with confidence.</h1><p>One workspace for structured learning, course creation and meaningful assessment.</p><div className="row"><span>01 Â· Learn</span><span>02 Â· Practice</span><span>03 Â· Achieve</span></div></section><section className="login-form"><div className="panel stack w-full max-w-md"><p className="eyebrow">Your learning workspace</p><h1>{mode?"Create account":"Welcome back"}</h1><p className="muted">Sign in with your organization credentials.</p><Form key={String(mode)} submit={mode?"Register and sign in":"Sign in"} action={async d=>{const body=loginSchema.parse({organization:val(d,"organization"),email:val(d,"email"),password:val(d,"password")});if(mode){await register({...body,name:val(d,"name")});}await login(body);}}><Field name="organization" label="Organization" value="edusphere-demo"/>{mode&&<Field name="name" label="Full name"/>}<Field name="email" label="Email" type="email"/><Field name="password" label="Password" type="password"/></Form><button className="secondary" onClick={()=>setMode(v=>!v)}>{mode?"Back to sign in":"Create learner account"}</button><small>Registration is available only when enabled by your administrator.</small></div></section></main>;
}
export function Meter({ value }: { value: number }) { const n=Math.max(0,Math.min(100,value));return <div className="progress" role="progressbar" aria-label="Lesson completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={n}><div style={{width:`${n}%`}}/></div>; }

