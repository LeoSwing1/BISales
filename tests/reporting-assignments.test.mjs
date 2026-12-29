import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {reportingAssignments} from '../reporting-assignments.mjs';

test('reporting assignments are validated, scoped and administrator managed',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,role TEXT,team_id INTEGER,active INTEGER);
 CREATE TABLE reporting_assignments(employee_id INTEGER PRIMARY KEY,manager_id INTEGER,tl_id INTEGER,updated_by INTEGER,updated_at TEXT);
 INSERT INTO users VALUES(1,'Employee','ASSOCIATE',10,1),(2,'Manager','MANAGER',10,1),(3,'Leader','TL',10,1),(4,'Other','MANAGER',20,1),(5,'Admin','ADMIN',NULL,1);`);
 const q=async(s,...a)=>db.prepare(s).all(...a),one=async(s,...a)=>db.prepare(s).get(...a),run=async(s,...a)=>db.prepare(s).run(...a);
 const check=(v,m,status=400)=>{if(!v)throw Object.assign(Error(m),{status})};
 const svc=reportingAssignments({q,one,run,check,num:v=>Number(v)||null,now:()=>new Date().toISOString(),event:async()=>{},input:async r=>r,json:(r,s,d)=>Object.assign(r,d)});
 const emp={id:1,role:'ASSOCIATE'},admin={id:5,role:'ADMIN'};
 try{
  await assert.rejects(svc.route({manager_id:2,tl_id:3},{},emp,'/api/admin/reporting-assignments/1','POST'),e=>e.status===403);
  await assert.rejects(svc.save(1,'ASSOCIATE',10,4,3,admin));
  await assert.rejects(svc.save(1,'ASSOCIATE',10,2,2,admin));
  await assert.rejects(svc.save(1,'ASSOCIATE',10,2,null,admin));
  await svc.route({manager_id:2,tl_id:3},{},admin,'/api/admin/reporting-assignments/1','POST');
  const r={};await svc.route({},r,emp,'/api/reporting-assignments','GET');
  assert.equal(r[0].manager_name,'Manager');assert.equal(r[0].tl_name,'Leader');
  assert.equal((await one('SELECT updated_by FROM reporting_assignments')).updated_by,5);
 }finally{db.close()}
});
