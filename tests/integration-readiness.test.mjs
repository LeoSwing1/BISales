import test from 'node:test';
import assert from 'node:assert/strict';
import {integrationReadiness} from '../integration-readiness.mjs';

function deps(realtimeTable=true){
 return {
  one:async sql=>{if(sql.includes('realtime_channels')&&!realtimeTable)throw Error('missing table');return {ok:1}},
  q:async()=>[{status:'QUEUED',n:2},{status:'ACCEPTED',n:1}],
  databaseMode:'postgres',brevoConfigured:()=>true,exotelEnabled:()=>false,
  transcriptionEnabled:()=>false,realtimeConfig:()=>({key:'secret-sentinel'}),
  pushConfig:()=>null,insightsEnabled:()=>false
 };
}
test('readiness distinguishes configuration from live verification and redacts secrets',async()=>{
 const r=await integrationReadiness(deps(),{CRON_SECRET:'secret-sentinel-123456'});
 assert.equal(r.checks.find(c=>c.id==='database').state,'connected');
 assert.equal(r.checks.find(c=>c.id==='realtime').state,'verify');
 assert.equal(r.checks.find(c=>c.id==='brevo').state,'verify');
 assert.equal(r.checks.find(c=>c.id==='push').state,'pending');
 assert.equal(r.checks.find(c=>c.id==='exotel').state,'optional');
 assert.deepEqual(r.emailQueue,{QUEUED:2,ACCEPTED:1});
 assert.equal(r.providerRequestsMade,false);
 assert.doesNotMatch(JSON.stringify(r),/secret-sentinel/);
});
test('missing realtime schema is reported without hiding other checks',async()=>{
 const r=await integrationReadiness(deps(false),{});
 assert.equal(r.checks.find(c=>c.id==='realtime').state,'pending');
 assert.equal(r.checks.find(c=>c.id==='cron').state,'pending');
});
