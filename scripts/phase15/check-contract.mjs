import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
const read = p => JSON.parse(fs.readFileSync(path.join(root,p),'utf8').replace(/^\uFEFF/,''));
const spec = read('docs/api/openapi.json');
const actual = new Set(['GET /health','GET /ready']);
const modules = path.join(root,'apps/backend/src/modules');
for (const dir of fs.readdirSync(modules)) {
  const file = path.join(modules,dir,'routes.ts');
  if (!fs.existsSync(file)) continue;
  const text = fs.readFileSync(file,'utf8');
  const base = text.match(/const\s+path\s*=\s*"([^"]+)"/)?.[1];
  for (const match of text.matchAll(/router\.(get|post|put|patch|delete)\(\s*(?:"([^"]+)"|`\$\{path\}([^`]*)`|(path)\b)/g)) {
    const route = match[2] ?? (base + (match[3] ?? ''));
    assert.ok(route.startsWith('/'),`Unresolved path in ${dir}`);
    actual.add(`${match[1].toUpperCase()} /api/v1${route.replace(/:(\w+)/g,'{$1}')}`);
  }
}
const documented = new Set(); const ids = new Set();
for (const [route, methods] of Object.entries(spec.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    documented.add(`${method.toUpperCase()} ${route}`);
    assert.ok(!ids.has(operation.operationId), `Duplicate operation: ${operation.operationId}`);
    ids.add(operation.operationId);
    for (const [_, name] of route.matchAll(/\{(\w+)\}/g)) assert.ok(operation.parameters?.some(p=>p.name===name&&p.in==='path'&&p.required),`Missing parameter ${name}`);
    assert.ok(Object.keys(operation.responses).some(c=>c.startsWith('2')),`Missing success response ${route}`);
    for (const requirement of operation.security ?? []) for(const scheme of Object.keys(requirement)) assert.ok(spec.components.securitySchemes[scheme]);
  }
}
assert.deepEqual([...documented].sort(),[...actual].sort(),'Source routes and documentation differ');
const collection=read('docs/api/EduSphere.postman_collection.json');
const names=new Set(collection.item.flatMap(f=>f.item.map(i=>i.name)));
for (const id of ids) assert.ok(names.has(id),`Missing Postman request: ${id}`);
const env=read('docs/api/EduSphere.local.postman_environment.json');
for (const key of ['demoPassword','accessToken','refreshToken','sandboxSignature']) assert.equal(env.values.find(v=>v.key===key)?.value,'');
assert.deepEqual(read('docs/api/agent-tools.json'),read('apps/backend/src/modules/agent/tools.json'));
console.log(`PASS: ${documented.size} API operations match source; Postman and agent tool contracts checked.`);
