import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {employeeOverview,summarizeTeams} from '../employee-overview.mjs';

test('team targets aggregate individual goals and respect approved exceptions',()=>{
 const groups=summarizeTeams([
  {team_id:1,team_name:'North',target:30,connected:40,attempts:45,connected_calls:40},
  {team_id:1,team_name:'North',target:30,connected:10,attempts:12,connected_calls:10},
  {team_id:1,team_name:'North',target:30,connected:0,attempts:0,connected_calls:0,excused:true},
  {team_id:2,team_name:'South',target:20,connected:0,attempts:0,connected_calls:0,excused:true}
 ]);
 assert.deepEqual(groups.map(g=>[g.team_id,g.target,g.connected,g.remaining,g.met,g.status]),[
  [1,60,50,20,1,'IN_PROGRESS'],[2,0,0,0,0,'EXCEPTION']
 ]);
});

test('employee profiles enforce scope and exclude transferred team records',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`
 CREATE TABLE teams(id INTEGER PRIMARY KEY,name TEXT);
 CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,username TEXT,role TEXT,team_id INTEGER,active INTEGER);
 CREATE TABLE daily_targets(agent_id INTEGER,target INTEGER);
 CREATE TABLE workday_exceptions(agent_id INTEGER,day TEXT);
 CREATE TABLE reporting_assignments(employee_id INTEGER,manager_id INTEGER,tl_id INTEGER);
 CREATE TABLE leads(id INTEGER PRIMARY KEY,business TEXT,status TEXT,follow_up TEXT,updated_at TEXT,owner_id INTEGER,team_id INTEGER);
 CREATE TABLE calls(id INTEGER PRIMARY KEY,lead_id INTEGER,agent_id INTEGER,team_id INTEGER,started_at TEXT,ended_at TEXT,phase TEXT,outcome TEXT,classification TEXT);
 CREATE TABLE events(id INTEGER PRIMARY KEY,actor_id INTEGER,lead_id INTEGER,call_id INTEGER,action TEXT,created_at TEXT);
 INSERT INTO teams VALUES(1,'North'),(2,'South');
 INSERT INTO users VALUES(1,'Admin','admin','ADMIN',NULL,1),(2,'Manager','manager','MANAGER',1,1),(3,'Employee','employee','ASSOCIATE',1,1),(4,'Other','other','MANAGER',2,1);
 INSERT INTO leads VALUES(1,'Current','HOT',NULL,'2026-01-01',3,1),(2,'Transferred','COLD',NULL,'2026-01-01',3,2);
 INSERT INTO calls VALUES(1,1,3,1,'2026-01-01','2026-01-01','DONE','CONNECTED','HOT'),(2,2,3,2,'2026-01-01','2026-01-01','DONE','CONNECTED','COLD');
 `);
 const q=async(s,...a)=>db.prepare(s).all(...a),one=async(s,...a)=>db.prepare(s).get(...a);
 const check=(ok,msg,status)=>{if(!ok)throw Object.assign(Error(msg),{status})};
 const api=employeeOverview({q,one,check});
 try{
  const manager=await api.get({id:2,role:'MANAGER',team_id:1},3);
  assert.deepEqual(manager.leads.map(x=>x.id),[1]);
  assert.deepEqual(manager.calls.map(x=>x.id),[1]);
  assert.equal((await api.get({id:1,role:'ADMIN'},3)).calls.length,2);
  await assert.rejects(api.get({id:4,role:'MANAGER',team_id:2},3),{status:404});
  await assert.rejects(api.get({id:5,role:'ASSOCIATE',team_id:1},3),{status:404});
  await assert.rejects(api.get({id:6,role:'AUDITOR',team_id:1},3),{status:404});
 }finally{db.close()}
});
