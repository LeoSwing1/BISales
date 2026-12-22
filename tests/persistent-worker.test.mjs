import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
test('persistent server runs its worker and reports status to an administrator',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'bi-worker-'));
 const env={...process.env};
 for(const key of Object.keys(env))if(/^(BI_|VERCEL|BREVO_|EXOTEL_|TRANSCRIPTION_|OPENAI_|AI_|DATABASE_URL|CRON_SECRET|COOKIE_SECURE)/.test(key))delete env[key];
 Object.assign(env,{BI_DATABASE_MODE:'sqlite',BI_DB_PATH:join(dir,'test.db'),BI_ADMIN_PASSWORD:'Worker-test-password-123',BI_ADMIN_USERNAME:'admin',BI_WORKER_ENABLED:'true',BI_WORKER_INTERVAL_MS:'1000',HOST:'127.0.0.1',PORT:'0'});
 const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('../',import.meta.url),env,stdio:['ignore','pipe','pipe']});
 const closed=new Promise(resolve=>child.once('close',resolve));
 try{
  const base=await new Promise((resolve,reject)=>{
   let output='';const timer=setTimeout(()=>reject(Error('Startup timeout')),15000);
   child.stdout.on('data',chunk=>{output+=chunk;const m=output.match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0])}});
   child.once('exit',code=>{clearTimeout(timer);reject(Error('Server exited '+code))});
  });
  const login=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:env.BI_ADMIN_PASSWORD})});
  assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];let state;
  for(let i=0;i<60;i++){const r=await fetch(base+'/api/runtime',{headers:{Cookie:cookie}});assert.equal(r.status,200);state=await r.json();if(state.worker.last_completed)break;await delay(250)}
  assert.equal(state.mode,'persistent');assert.equal(state.worker.enabled,true);assert.ok(state.worker.last_completed);
  assert.equal(state.worker.jobs.housekeeping?.status,'ok');
  for(const job of ['mail','provider','push'])assert.equal(state.worker.jobs[job]?.status,'disabled',job);
 }finally{child.kill('SIGTERM');await closed;rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100})}
});
