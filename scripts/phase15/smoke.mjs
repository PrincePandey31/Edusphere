import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const base='http://127.0.0.1:8085';
const origin=fs.readFileSync(path.join(root,'deploy/.env'),'utf8').match(/^PUBLIC_ORIGIN=(.+)$/m)?.[1].trim().replace(/^['"]|['"]$/g,'') || 'http://localhost:8085';
const results=[];
async function check(name,route,status,options={},predicate=()=>true){
  const start=Date.now(); let code=0,ok=false,data;
  try {const response=await fetch(base+route,{...options,redirect:'error',signal:AbortSignal.timeout(15000),headers:{Origin:origin,...options.headers}});code=response.status;data=code===204?null:await response.json();ok=code===status&&predicate(data);}catch{}
  results.push({name,expected:status,status:code,ok,milliseconds:Date.now()-start});console.log(`${ok?'PASS':'FAIL'} ${name}: ${code} (expected ${status})`);return ok?data:null;
}
const post=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
await check('health','/health',200);
await check('readiness','/ready',200,{},d=>d.status==='ready'&&d.database===true&&d.redis===true);
await check('missing authentication','/api/v1/auth/me',401);
await check('invalid login payload','/api/v1/auth/login',400,post({}));
const password=process.env.EDUSPHERE_PHASE15_PASSWORD;
if(password){
 const login=await check('learner login','/api/v1/auth/login',200,post({organization:'edusphere-demo',email:'learner@edusphere.test',password}),d=>d.success===true&&typeof d.data?.accessToken==='string');
 if(login){const headers={Authorization:`Bearer ${login.data.accessToken}`};try{
 await check('current learner','/api/v1/auth/me',200,{headers},d=>d.data?.role==='LEARNER');
 await check('course catalog','/api/v1/courses',200,{headers},d=>d.success===true);
 await check('own enrollments','/api/v1/enrollments',200,{headers},d=>d.success===true);
 await check('learner staff access denied','/api/v1/courses/manage',403,{headers});
 } finally {await check('revoke session','/api/v1/auth/logout',204,{method:'POST',headers});}}
}else console.log('Authenticated checks skipped: set EDUSPHERE_PHASE15_PASSWORD to enable.');
const dir=path.join(root,'docs/evidence/phase15');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'api-smoke.json'),JSON.stringify({utc:new Date().toISOString(),authenticatedChecksRequested:!!password,results},null,2)+'\n');
if(results.some(r=>!r.ok))process.exitCode=1;
