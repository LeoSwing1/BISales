import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {teamMessages} from '../team-messages.mjs';
test('team chat is scoped and notices require supervisors',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE teams(id INTEGER PRIMARY KEY); INSERT INTO teams VALUES(1),(2);
 CREATE TABLE users(id INTEGER PRIMARY KEY,team_id INTEGER,active INTEGER);
 INSERT INTO users VALUES(1,1,1),(2,1,1),(3,2,1);
 CREATE TABLE team_messages(id INTEGER PRIMARY KEY,team_id INTEGER,actor_id INTEGER,kind TEXT,body TEXT,created_at TEXT);
 CREATE TABLE notifications(user_id INTEGER,message TEXT,created_at TEXT);`);
 const q=async(s,...a)=>db.prepare(s).all(...a),one=async(s,...a)=>db.prepare(s).get(...a),run=async(s,...a)=>db.prepare(s).run(...a);
 const check=(ok,msg,status=400)=>{if(!ok)throw Object.assign(Error(msg),{status})};
 const route=teamMessages({q,one,run,tx:async f=>f(),check,num:Number,str:v=>String(v||'').trim(),now:()=>new Date().toISOString(),event:async()=>{},input:async r=>r,json:(r,s,d)=>Object.assign(r,{data:d})});
 const emp={id:1,role:'ASSOCIATE',team_id:1},mgr={id:2,role:'MANAGER',team_id:1},other={id:3,role:'ASSOCIATE',team_id:2},url=new URL('https://local/api/team-messages?team_id=2');
 try{
  await assert.rejects(route({body:'Notice',kind:'NOTICE'},{},emp,'/api/team-messages','POST',url));
  await route({body:'Team update',kind:'NOTICE'},{},mgr,'/api/team-messages','POST',url);
  const a={},b={};await route({},a,emp,'/api/team-messages','GET',url);await route({},b,other,'/api/team-messages','GET',url);
  assert.equal(a.data.length,1);assert.equal(b.data.length,0);
 }finally{db.close()}
});
