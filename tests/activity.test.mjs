import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

test('activity records actors, scopes teams, protects details and pages history',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'bi-activity-')),dbPath=join(dir,'test.db');
 const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{PATH:process.env.PATH,BI_DATABASE_MODE:'sqlite',BI_DB_PATH:dbPath,BI_ADMIN_PASSWORD:'test-admin-password-123',BI_WORKER_ENABLED:'false',HOST:'127.0.0.1',PORT:'0'}});
 const closed=new Promise(r=>child.once('close',r));
 try{
  const base=await new Promise((resolve,reject)=>{let out='';child.stdout.on('data',b=>{out+=b;const m=out.match(/http:\/\/127\.0\.0\.1:\d+/);if(m)resolve(m[0])});child.once('exit',c=>reject(Error('Server exited '+c)))});
  async function request(path,{cookie,method='GET',body}={}){
   const r=await fetch(base+'/api'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   return {status:r.status,cookie:r.headers.get('set-cookie')?.split(';')[0],data:await r.json()};
  }
  const post=(path,body,cookie)=>request(path,{method:'POST',body,cookie});
  const get=(path,cookie)=>request(path,{cookie});
  const login=async(username,password)=>{const r=await post('/login',{username,password});assert.equal(r.status,200);return r.cookie};
  const admin=await login('admin','test-admin-password-123');
  const a=(await post('/teams',{name:'North'},admin)).data.id;
  const b=(await post('/teams',{name:'South'},admin)).data.id;
  const pass='test-employee-password-123';
  async function user(username,role,team_id){
   const r=await post('/users',{username,name:username,role,team_id,password:pass},admin);
   assert.equal(r.status,201);return r.data.id;
  }
  const northId=await user('north.agent','ASSOCIATE',a);
  await user('south.agent','ASSOCIATE',b);
  await user('north.manager','MANAGER',a);
  await user('north.auditor','AUDITOR',a);
  const north=await login('north.agent',pass),south=await login('south.agent',pass);
  const manager=await login('north.manager',pass),auditor=await login('north.auditor',pass);
  const entry=async(cookie,phone,remarks)=>{const r=await post('/customer-entries',{phone,business:'Test customer',remarks},cookie);assert.equal(r.status,201);return r.data.lead_id};
  const nLead=await entry(north,'9876543210','private north note');
  const sLead=await entry(south,'9876543211','private south note');
  assert.equal((await get('/activity')).status,401);
  const all=await get('/activity?category=customers',admin);
  assert.equal(all.status,200);
  assert.ok(all.data.rows.some(r=>r.lead_id===nLead&&r.name==='north.agent'));
  assert.ok(all.data.rows.some(r=>r.lead_id===sLead));
  assert.ok(!JSON.stringify(all.data).includes('private north note'));
  const scoped=await get('/activity?category=customers',manager);
  assert.ok(scoped.data.rows.some(r=>r.lead_id===nLead));
  assert.ok(!scoped.data.rows.some(r=>r.lead_id===sLead));
  assert.equal((await get('/activity?team='+b,manager)).status,403);
  assert.ok((await get('/activity?category=customers',auditor)).data.rows.length===0);
  assert.ok(!(await get('/activity?category=customers',north)).data.rows.some(r=>r.lead_id===sLead));
  assert.equal((await get('/activity?day=2026-02-31',admin)).status,400);
  assert.equal((await get('/activity?category=bogus',admin)).status,400);
  assert.ok((await get('/activity?search=north.agent',admin)).data.rows.every(r=>r.username==='north.agent'));
  const sessions=await get('/activity/sessions',manager);
  assert.ok(sessions.data.rows.some(r=>r.id===northId));
  assert.ok(!sessions.data.rows.some(r=>r.username==='south.agent'));
  assert.ok(!JSON.stringify(sessions.data).includes('session_hash'));
  assert.ok(sessions.data.rows.some(r=>r.id===northId&&r.browser!=='Unavailable'));
  // A later transfer must not expose past team events to the new team.
  const db=new DatabaseSync(dbPath);
  db.prepare('UPDATE users SET team_id=? WHERE id=?').run(b,northId);
  db.prepare("INSERT INTO events(actor_id,lead_id,call_id,action,detail,created_at) VALUES(?,NULL,NULL,'LEGACY_TEST','{}',?)").run(northId,new Date().toISOString());
  db.close();
  const old=await get('/activity?category=customers',manager);
  assert.ok(old.data.rows.some(r=>r.lead_id===nLead));
  assert.ok(!(await get('/activity',manager)).data.rows.some(r=>r.action==='LEGACY_TEST'));
  for(let i=0;i<55;i++)await post('/activity/visit',{page:i%2?'workspace':'datasheet'},admin);
  const first=(await get('/activity',admin)).data;
  assert.equal(first.rows.length,50);assert.ok(first.next);
  const second=(await get('/activity?before='+first.next,admin)).data;
  assert.ok(second.rows.every(r=>r.id<first.next));
  assert.equal((await post('/activity/visit',{page:'secret arbitrary text'},admin)).status,400);
 }finally{child.kill();await closed;rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100})}
});
