import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {jobHistory} from '../job-history.mjs';
test('job history records success, failure and source without leaking payloads',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE events(id INTEGER PRIMARY KEY,actor_id INTEGER,action TEXT,detail TEXT,created_at TEXT)');
 const q=async(s,...a)=>db.prepare(s).all(...a),run=async(s,...a)=>db.prepare(s).run(...a);
 const jobs=jobHistory({q,run,now:()=>new Date().toISOString()});
 try{
  const result=await jobs.execute('email','scheduled-endpoint',null,async()=>({processed:3,accepted:2,escalated:4,secret:'private'}));
  assert.equal(result.processed,3);
  await assert.rejects(jobs.execute('push','admin',1,async()=>{throw Error('private failure')}));
  const rows=await jobs.recent();
  assert.equal(rows.length,2);assert.equal(rows[0].status,'FAILED');assert.equal(rows[1].result.accepted,2);assert.equal(rows[1].result.escalated,4);
  assert.ok(!JSON.stringify(rows).includes('private'));
  await assert.rejects(jobs.execute('unknown','admin',1,async()=>({})));
 }finally{db.close()}
});
