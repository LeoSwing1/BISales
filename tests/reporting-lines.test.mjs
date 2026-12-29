import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {reportingLines} from '../reporting-lines.mjs';
test('employee requests are team scoped and require admin approval',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,role TEXT,team_id INTEGER,active INTEGER);
 CREATE TABLE reporting_lines(employee_id INTEGER PRIMARY KEY,manager_id INTEGER,status TEXT,reviewed_by INTEGER,updated_at TEXT);
 INSERT INTO users VALUES(1,'Employee','ASSOCIATE',10,1),(2,'Manager','MANAGER',10,1),(3,'Other','MANAGER',20,1),(4,'Admin','ADMIN',NULL,1);`);
 const q=async(s,...a)=>db.prepare(s).all(...a),one=async(s,...a)=>db.prepare(s).get(...a),run=async(s,...a)=>db.prepare(s).run(...a);
 const check=(ok,msg,status=400)=>{if(!ok)throw Object.assign(Error(msg),{status})};
 const svc=reportingLines({q,one,run,tx:async f=>f(),check,num:Number,now:()=>new Date().toISOString(),event:async()=>{},input:async r=>r,json:(r,s,d)=>Object.assign(r,d)});
 const emp={id:1,role:'ASSOCIATE',team_id:10},admin={id:4,role:'ADMIN'};
 try{
  const r={};await svc.route({},r,emp,'/api/reporting-line','GET');assert.deepEqual(r.managers.map(m=>m.id),[2]);
  await assert.rejects(svc.route({manager_id:3},{},emp,'/api/reporting-line','POST'));
  await svc.route({manager_id:2},{},emp,'/api/reporting-line','POST');
  await assert.rejects(svc.route({employee_id:1,approve:true},{},emp,'/api/reporting-line/review','POST'));
  await svc.route({employee_id:1,approve:true},{},admin,'/api/reporting-line/review','POST');
  assert.equal((await one('SELECT status FROM reporting_lines WHERE employee_id=1')).status,'APPROVED');
 }finally{db.close()}
});
