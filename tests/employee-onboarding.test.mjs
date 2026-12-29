import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('invited employee receives generated username, sets password and completes onboarding',{timeout:30000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'bi-onboarding-'));
 const capture=join(dir,'mail.txt');
 const child=spawn(process.execPath,['--import','./tests/mock-brevo.mjs','server.mjs'],{cwd:new URL('..',import.meta.url),env:{PATH:process.env.PATH,BI_DATABASE_MODE:'sqlite',BI_DB_PATH:join(dir,'test.db'),BI_ADMIN_PASSWORD:'test-admin-password-123',BI_ADMIN_USERNAME:'admin',BI_WORKER_ENABLED:'false',BREVO_API_KEY:'test-only',BREVO_SENDER_EMAIL:'sender@example.test',BI_TEST_CAPTURE:capture,HOST:'127.0.0.1',PORT:'0'}});
 const closed=new Promise(resolve=>child.once('close',resolve));
 try{
  const base=await new Promise((resolve,reject)=>{
   let out='';child.stdout.on('data',b=>{out+=b;const m=out.match(/http:\/\/127\.0\.0\.1:\d+/);if(m)resolve(m[0])});
   child.once('error',reject);child.once('exit',code=>reject(Error('Server exited '+code)));
  });
  const req=(path,body,cookie)=>fetch(base+'/api'+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  const login=await req('/login',{username:'admin',password:'test-admin-password-123'});assert.equal(login.status,200);
  const admin=login.headers.get('set-cookie').split(';')[0];
  const team=await req('/teams',{name:'Sales'},admin);assert.equal(team.status,201);const teamId=(await team.json()).id;
  const existing=await req('/users',{name:'Existing',username:'alex.sharma',role:'ASSOCIATE',team_id:teamId,password:'test-employee-password'},admin);assert.equal(existing.status,201);
  const invite=await req('/users',{name:'Alex Sharma',email:'customer@example.test',role:'ASSOCIATE',team_id:teamId,invite:true},admin);assert.equal(invite.status,201);
  const created=await invite.json();assert.equal(created.username,'alex.sharma.2');assert.equal(created.email_accepted,true);
  const duplicate=await req('/users',{name:'Another name',email:'customer@example.test',role:'ASSOCIATE',team_id:teamId,invite:true},admin);assert.equal(duplicate.status,409);
  assert.ok(readFileSync(capture,'utf8').includes('Username: '+created.username));
  const token=readFileSync(capture,'utf8').match(/#reset=([a-f0-9]{64})/)[1];
  const reset=await req('/auth/reset',{token,password:'test-employee-password-456'});assert.equal(reset.status,200);assert.equal((await reset.json()).username,created.username);
  assert.equal((await req('/auth/reset',{token,password:'test-employee-password-456'})).status,400);
  const employeeLogin=await req('/login',{username:created.username,password:'test-employee-password-456'});assert.equal(employeeLogin.status,200);
  const employee=employeeLogin.headers.get('set-cookie').split(';')[0];
  assert.equal((await req('/admin/onboarding',undefined,employee)).status,403);
  assert.deepEqual(await (await req('/onboarding',undefined,employee)).json(),{saved:false,dismissed:false});
  assert.equal((await req('/onboarding/dismiss',{},employee)).status,200);
  assert.equal((await (await req('/onboarding',undefined,employee)).json()).dismissed,true);
  const status=await (await req('/admin/onboarding',undefined,admin)).json();
  assert.ok(status.find(r=>r.id===created.id).first_login);
 }finally{child.kill();await closed;rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100})}
});
