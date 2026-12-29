import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {workBoard,workFile} from '../work-board.mjs';

test('work attachments preview safely and reject unsupported files',async()=>{
 const data=Buffer.from('Name,City\nExample,Noida').toString('base64');
 const file=await workFile('contacts.csv',data);
 assert.match(file.preview,/Example \| Noida/);
 await assert.rejects(workFile('bad.exe',data));
 await assert.rejects(workFile('bad.pdf',data));
});

test('assignments respect personal, team and supervisor audiences',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,role TEXT,team_id INTEGER,active INTEGER);
 CREATE TABLE teams(id INTEGER PRIMARY KEY);
 CREATE TABLE team_work_items(id INTEGER PRIMARY KEY,team_id INTEGER,author_id INTEGER,audience TEXT,recipient_id INTEGER,body TEXT,tags TEXT,due_at TEXT,created_at TEXT,file_name TEXT,file_data TEXT,preview TEXT);
 CREATE TABLE team_work_replies(id INTEGER PRIMARY KEY,item_id INTEGER,user_id INTEGER,body TEXT,created_at TEXT);
 CREATE TABLE team_work_completions(item_id INTEGER,user_id INTEGER,completed_at TEXT,PRIMARY KEY(item_id,user_id));
 CREATE TABLE notifications(user_id INTEGER,message TEXT,created_at TEXT);
 INSERT INTO teams VALUES(10),(20);
 INSERT INTO users VALUES(1,'MANAGER',10,1),(2,'ASSOCIATE',10,1),(3,'ASSOCIATE',10,1),(4,'ASSOCIATE',20,1),(5,'AUDITOR',10,1); `);
 const q=async(s,...a)=>db.prepare(s).all(...a),one=async(s,...a)=>db.prepare(s).get(...a),run=async(s,...a)=>db.prepare(s).run(...a);
 const check=(v,m,status=400)=>{if(!v)throw Object.assign(Error(m),{status})};
 const svc=workBoard({q,one,run,tx:async f=>f(),check,num:v=>Number(v)||null,str:v=>String(v||''),now:()=>new Date().toISOString(),event:async()=>{},input:async r=>r,json:(r,s,d)=>Object.assign(r,{status:s,data:d})});
 const manager={id:1,role:'MANAGER',team_id:10},a={id:2,role:'ASSOCIATE',team_id:10},b={id:3,role:'ASSOCIATE',team_id:10},other={id:4,role:'ASSOCIATE',team_id:20};
 const post=(u,body)=>svc.route(body,{},u,'/api/work-board','POST',new URL('http://localhost'));
 const list=async u=>{const r={};await svc.route({},r,u,'/api/work-board','GET',new URL('http://localhost?team_id=10'));return r.data};
 try{
  await post(manager,{audience:'TEAM',body:'Team update'});
  await post(manager,{audience:'PERSONAL',recipient_id:2,body:'Private'});
  await post(manager,{audience:'SUPERVISORS',body:'Supervisor notes'});
  await assert.rejects(post(a,{audience:'TEAM',body:'No'}),e=>e.status===403);
  assert.equal((await list(a)).length,2);assert.equal((await list(b)).length,1);assert.equal((await list(other)).length,0);
  await assert.rejects(svc.route({}, {},b,'/api/work-board/2/file','GET'),e=>e.status===404);
  await assert.rejects(svc.route({}, {},{id:5,role:'AUDITOR',team_id:10},'/api/work-board/1/complete','POST'),e=>e.status===403);
 }finally{db.close()}
});
