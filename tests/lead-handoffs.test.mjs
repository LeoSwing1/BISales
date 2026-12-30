import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {leadHandoffs} from '../lead-handoffs.mjs';

test('employee submissions route to assigned supervisors and decisions stay scoped',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,role TEXT,team_id INTEGER,active INTEGER);
 CREATE TABLE leads(id INTEGER PRIMARY KEY,business TEXT,owner_id INTEGER,team_id INTEGER);
 CREATE TABLE reporting_assignments(employee_id INTEGER PRIMARY KEY,manager_id INTEGER,tl_id INTEGER);
 CREATE TABLE events(id INTEGER PRIMARY KEY,actor_id INTEGER,lead_id INTEGER,action TEXT,detail TEXT,created_at TEXT);
 CREATE TABLE notifications(user_id INTEGER,message TEXT,created_at TEXT);
 INSERT INTO users VALUES(1,'Employee','ASSOCIATE',10,1),(2,'Manager','MANAGER',10,1),(3,'TL','TL',10,1),(4,'Other','MANAGER',20,1),(5,'Admin','ADMIN',NULL,1);
 INSERT INTO leads VALUES(7,'Example',1,10);
 INSERT INTO reporting_assignments VALUES(1,2,3);`);
 const q=async(s,...a)=>db.prepare(s).all(...a),one=async(s,...a)=>db.prepare(s).get(...a),run=async(s,...a)=>db.prepare(s).run(...a);
 const check=(v,m,status=400)=>{if(!v)throw Object.assign(Error(m),{status})};
 const num=v=>Number(v)>0?Number(v):null;
 const getLead=async(u,id)=>{const l=await one('SELECT * FROM leads WHERE id=?',id);check(l&&(u.role==='ADMIN'||(u.role==='ASSOCIATE'?l.owner_id===u.id:l.team_id===u.team_id)),'Not found',404);return l};
 const event=async(u,action,lead,call,d)=>run('INSERT INTO events(actor_id,lead_id,action,detail,created_at) VALUES(?,?,?,?,?)',u.id,lead,action,JSON.stringify(d),'2026-12-29');
 const svc=leadHandoffs({q,one,run,tx:async f=>f(),now:()=> '2026-12-29',check,str:v=>String(v||'').trim(),num,sameTeam:(u,t)=>u.role==='ADMIN'||u.team_id===t,getLead,event,input:async r=>r,json:(r,status,data)=>Object.assign(r,{status,data})});
 const employee={id:1,role:'ASSOCIATE',team_id:10},manager={id:2,role:'MANAGER',team_id:10},other={id:4,role:'MANAGER',team_id:20},admin={id:5,role:'ADMIN'};
 const route=async(u,path,method,body={})=>{const res={};await svc.route(body,res,u,path,method,new URL('http://localhost'));return res.data};
 try{
  await svc.forwardSubmission(employee,7);await svc.forwardSubmission(employee,7);
  assert.equal((await one("SELECT count(*) n FROM events WHERE action='LEAD_HANDOFF_REQUESTED'")).n,2);
  assert.equal((await route(manager,'/api/lead-handoffs','GET')).length,1);
  assert.equal((await route(other,'/api/lead-handoffs','GET')).length,0);
  assert.equal((await route(admin,'/api/lead-handoffs','GET')).length,2);
  await assert.rejects(route(employee,'/api/lead-handoffs','GET'),e=>e.status===403);
  await assert.rejects(route(employee,'/api/lead-handoffs','POST',{lead_id:7,target_id:4,reason:'No',priority:'NORMAL'}),e=>e.status===403);
  const request=(await route(manager,'/api/lead-handoffs','GET'))[0];
  await route(manager,'/api/lead-handoffs/'+request.id+'/decision','POST',{decision:'RETURNED',note:'Add details'});
  await assert.rejects(route(manager,'/api/lead-handoffs/'+request.id+'/decision','POST',{decision:'REVIEWED',note:'Again'}),e=>e.status===409);
  assert.equal((await route(manager,'/api/lead-handoffs','GET'))[0].status,'RETURNED');
 }finally{db.close()}
});
