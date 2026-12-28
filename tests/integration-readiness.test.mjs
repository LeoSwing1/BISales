import test from 'node:test';
import assert from 'node:assert/strict';
import {integrationReadiness,READINESS_STATES,READINESS_LABELS} from '../integration-readiness.mjs';

function deps({realtimeTable=true,databaseUp=true,queue=[{status:'QUEUED',n:2},{status:'ACCEPTED',n:1}]}={}){
 return {
  one:async sql=>{
   if(!databaseUp)throw Error('connection refused');
   if(sql.includes('realtime_channels')&&!realtimeTable)throw Error('missing table');
   return {ok:1};
  },
  q:async()=>queue,
  databaseMode:'postgres',brevoConfigured:()=>true,exotelEnabled:()=>false,
  transcriptionEnabled:()=>false,realtimeConfig:()=>({key:'secret-sentinel'}),
  pushConfig:()=>null,insightsEnabled:()=>false
 };
}
const stateOf=(r,id)=>r.checks.find(c=>c.id===id).state;

test('every check reports one of the five published states',async()=>{
 const r=await integrationReadiness(deps(),{CRON_SECRET:'secret-sentinel-123456'});
 for(const c of r.checks){
  assert.ok(READINESS_STATES.includes(c.state),c.id+' reported '+c.state);
  assert.ok(READINESS_LABELS[c.state],c.state+' has no display label');
 }
 assert.deepEqual(Object.keys(READINESS_LABELS).sort(),[...READINESS_STATES].sort());
});

test('readiness distinguishes configuration from live verification and redacts secrets',async()=>{
 const r=await integrationReadiness(deps(),{CRON_SECRET:'secret-sentinel-123456'});
 assert.equal(stateOf(r,'database'),'working','the database answered this request');
 assert.equal(stateOf(r,'realtime'),'unverified','configured, socket untested');
 assert.equal(stateOf(r,'brevo'),'unverified','credentials present, delivery unproven');
 assert.equal(stateOf(r,'push'),'disabled','no VAPID configuration');
 assert.equal(stateOf(r,'exotel'),'disabled');
 assert.equal(stateOf(r,'cron'),'unverified');
 assert.deepEqual(r.emailQueue,{QUEUED:2,ACCEPTED:1});
 assert.equal(r.providerRequestsMade,false);
 assert.doesNotMatch(JSON.stringify(r),/secret-sentinel/,'secrets must never reach the response');
});

test('partial realtime setup reads as configured, not as working or disabled',async()=>{
 const r=await integrationReadiness(deps({realtimeTable:false}),{});
 assert.equal(stateOf(r,'realtime'),'configured');
 assert.match(r.checks.find(c=>c.id==='realtime').detail,/channel table is missing/);
 assert.equal(stateOf(r,'cron'),'disabled','a missing cron secret rejects every scheduled call');
});

test('a provider rejection is reported as failed rather than unverified',async()=>{
 const r=await integrationReadiness(deps({queue:[{status:'FAILED',n:3},{status:'ACCEPTED',n:1}]}),{});
 assert.equal(stateOf(r,'brevo'),'failed');
 assert.match(r.checks.find(c=>c.id==='brevo').detail,/3 queued message\(s\) were rejected/);
});

test('an unreachable database is reported on the page instead of raising',async()=>{
 // The readiness page is where an administrator diagnoses a broken database, so it
 // must still render every other check when the probe itself fails.
 const r=await integrationReadiness(deps({databaseUp:false}),{CRON_SECRET:'0123456789abcdef'});
 assert.equal(stateOf(r,'database'),'failed');
 assert.equal(stateOf(r,'cron'),'unverified','unrelated checks must survive a database outage');
 assert.ok(r.checks.length>=8);
 assert.deepEqual(r.emailQueue,{});
});

test('disabled optional integrations are never described as working',async()=>{
 const r=await integrationReadiness({...deps(),brevoConfigured:()=>false,realtimeConfig:()=>null},{});
 for(const id of ['brevo','realtime','push','exotel','transcription','insights'])assert.equal(stateOf(r,id),'disabled');
 assert.ok(!r.checks.some(c=>c.state==='working'&&c.id!=='database'));
});
