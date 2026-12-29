import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {READINESS_STATES} from '../integration-readiness.mjs';

test('readiness endpoint is restricted to admins and reads the active database',{timeout:20000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'bi-readiness-'));
 const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{PATH:process.env.PATH,BI_DATABASE_MODE:'sqlite',BI_DB_PATH:join(dir,'test.db'),BI_ADMIN_PASSWORD:'test-only-password-123',BI_ADMIN_USERNAME:'admin',BI_WORKER_ENABLED:'false',HOST:'127.0.0.1',PORT:'0'}});
 const closed=new Promise(resolve=>child.once('close',resolve));
 try{
  const port=await new Promise((resolve,reject)=>{
   let out='';child.stdout.on('data',b=>{out+=b;const m=out.match(/BI Sales running at http:\/\/127\.0\.0\.1:(\d+)/);if(m)resolve(Number(m[1]))});
   child.once('error',reject);child.once('exit',code=>reject(Error('Server exited '+code)));
  });
  const base='http://127.0.0.1:'+port+'/api';
  const request=(path,method='GET',body,cookie)=>fetch(base+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined});
  const login=async username=>{const r=await request('/login','POST',{username,password:'test-only-password-123'});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0]};
  assert.equal((await request('/admin/integration-readiness')).status,401);
  assert.equal((await request('/admin/job-history')).status,401);
  const admin=await login('admin');
  const team=await request('/teams','POST',{name:'Test team'},admin);assert.equal(team.status,201);
  const user=await request('/users','POST',{name:'Agent',username:'agent',role:'ASSOCIATE',team_id:(await team.json()).id,password:'test-only-password-123'},admin);assert.equal(user.status,201);
  const agent=await login('agent');
  assert.equal((await request('/admin/integration-readiness','GET',undefined,agent)).status,403);
  assert.equal((await request('/admin/job-history','GET',undefined,agent)).status,403);
  // Provider is disabled and this isolated server has no credentials.
  assert.equal((await request('/provider/run','POST',{},admin)).status,200);
  const history=await (await request('/admin/job-history','GET',undefined,admin)).json();
  assert.equal(history.runs[0].name,'provider');
  assert.equal(history.runs[0].source,'admin');
  assert.equal(history.runs[0].status,'FINISHED');

  const response=await request('/admin/integration-readiness','GET',undefined,admin);assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.providerRequestsMade,false);
  // The live SQLite database answered this request; Brevo has no credentials here.
  assert.equal(body.checks.find(c=>c.id==='database').state,'working');
  assert.equal(body.checks.find(c=>c.id==='brevo').state,'disabled');
  assert.equal(body.checks.find(c=>c.id==='cron').state,'disabled');
  for(const check of body.checks)assert.ok(READINESS_STATES.includes(check.state),check.id+' reported '+check.state);
  assert.doesNotMatch(JSON.stringify(body),/test-only-password/,'credentials must never reach the readiness response');
 }finally{child.kill();await closed;rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100})}
});
