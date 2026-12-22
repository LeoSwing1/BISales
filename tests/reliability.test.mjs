import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createECDH,randomBytes} from 'node:crypto';
import {pushService,pushFailureState} from '../push.mjs';
import {verifyProviderCall,reconciliationRoute} from '../provider-reconciliation.mjs';

test('provider reconciliation requires matching identity and both phone numbers',()=>{
 const expected={sid:'CA12345678',agentPhone:'9876543210',customerPhone:'+919876543211',accountSid:'account',startedAt:'2026-01-01T10:00:00Z'};
 const record={Sid:expected.sid,AccountSid:'account',From:'+91 9876543210',To:'9876543211',DateCreated:'2026-01-01T10:00:30Z'};
 assert.equal(verifyProviderCall(record,expected),true);
 for(const bad of [{Sid:'different'},{AccountSid:'other'},{From:'9876543212'},{To:''},{DateCreated:'2025-01-01T10:00:00Z'}])
  assert.equal(verifyProviderCall({...record,...bad},expected),false);
});
test('reconciliation refuses unauthorized actors before provider access',async()=>{
 const route=reconciliationRoute({check:(ok,msg,status)=>{if(!ok)throw Object.assign(new Error(msg),{status})},exotel:()=>{throw new Error('unexpected provider request')}});
 await assert.rejects(route({}, {}, {role:'ASSOCIATE'},'/api/calls/1/reconcile','POST'),e=>e.status===403);
});
test('push retries transient errors, caps attempts and removes expired subscriptions',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,active INTEGER); CREATE TABLE notifications(id INTEGER PRIMARY KEY,user_id INTEGER,seen INTEGER); CREATE TABLE push_subscriptions(endpoint TEXT PRIMARY KEY,user_id INTEGER,subscription TEXT,last_notification_id INTEGER,last_result TEXT,updated_at TEXT); INSERT INTO users VALUES(1,1); INSERT INTO notifications VALUES(1,1,0);');
 const ec=createECDH('prime256v1');ec.generateKeys();
 const endpoint='https://fcm.googleapis.com/fcm/send/example';
 const sub={endpoint,keys:{p256dh:ec.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
 db.prepare('INSERT INTO push_subscriptions VALUES(?,?,?,0,?,?)').run(endpoint,1,JSON.stringify(sub),'READY',new Date().toISOString());
 const q=async(s,...a)=>db.prepare(s).all(...a),one=async(s,...a)=>db.prepare(s).get(...a),run=async(s,...a)=>db.prepare(s).run(...a);
 let code=503,calls=0;
 const service=pushService({q,one,run,now:()=>new Date().toISOString()},{env:{BI_PUSH_PUBLIC_KEY:ec.getPublicKey().toString('base64url'),BI_PUSH_PRIVATE_KEY:ec.getPrivateKey().toString('base64url'),BI_PUSH_SUBJECT:'mailto:test@example.test'},loadWebPush:async()=>({default:{setVapidDetails(){},async sendNotification(){calls++;throw Object.assign(new Error('test'),{statusCode:code})}}})});
 const state=()=>db.prepare('SELECT last_result FROM push_subscriptions').get()?.last_result;
 const age=()=>db.exec("UPDATE push_subscriptions SET updated_at='2000-01-01T00:00:00.000Z'");
 try{
  await service.drain();assert.equal(state(),'RETRY_1');
  await service.drain();assert.equal(calls,1);
  age();await service.drain();assert.equal(state(),'RETRY_2');
  age();await service.drain();assert.equal(state(),'FAILED');
  age();await service.drain();assert.equal(calls,3);
  db.exec('INSERT INTO notifications VALUES(2,1,0)');code=410;
  await service.drain();assert.equal(state(),undefined);
  assert.equal(pushFailureState(400,1),'FAILED');assert.equal(pushFailureState(429,1),'RETRY_1');
 }finally{db.close()}
});

test('email retry only requeues definitive rejection for an unchanged active recipient',async()=>{
 const {mailService}=await import('../mail.mjs');
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,active INTEGER,email TEXT); CREATE TABLE email_outbox(id TEXT PRIMARY KEY,user_id INTEGER,recipient TEXT,status TEXT,provider_id TEXT,error TEXT,updated_at TEXT); INSERT INTO users VALUES(1,1,'a@example.test'); INSERT INTO email_outbox VALUES('failed',1,'a@example.test','FAILED','','Provider rejected request','old'),('uncertain',1,'a@example.test','UNCERTAIN','','Delivery could not be confirmed; review provider logs','old'),('accepted',1,'a@example.test','FAILED','provider-id','Provider rejected request','old');");
 const one=async(s,...a)=>db.prepare(s).get(...a),run=async(s,...a)=>db.prepare(s).run(...a),tx=async fn=>fn();
 const mail=mailService({one,run,tx});
 try{
  await assert.rejects(mail.retryFailed('uncertain'),e=>e.status===409);
  await assert.rejects(mail.retryFailed('accepted'),e=>e.status===409);
  await mail.retryFailed('failed');assert.equal((await one("SELECT status FROM email_outbox WHERE id='failed'")).status,'QUEUED');
  await assert.rejects(mail.retryFailed('failed'),e=>e.status===409);
  db.exec("UPDATE email_outbox SET status='FAILED',error='Provider rejected request' WHERE id='failed'; UPDATE users SET active=0");
  await assert.rejects(mail.retryFailed('failed'),e=>e.status===409);
 }finally{db.close()}
});

test('reconciliation links only an existing matching call and cannot link twice',async()=>{
 const started='2026-01-01T10:00:00.000Z';
 const state={id:1,lead_id:2,mode:'EXOTEL',provider_sid:null,provider_status:'unknown',started_at:started};
 let calls=0,events=0,response;
 const check=(ok,msg,status=400)=>{if(!ok)throw Object.assign(new Error(msg),{status})};
 const route=reconciliationRoute({
  check,str:v=>String(v||''),now:()=>started,exotelEnabled:()=>true,
  getCall:async()=>({...state}),input:async req=>req.body,
  one:async sql=>sql.includes('agent_phone')?{agent_phone:'9876543210',customer_phone:'9876543211'}:null,
  run:async(sql,...args)=>{if(sql.startsWith('UPDATE calls')){state.provider_sid=args[0];state.provider_status=args[1]}return {changes:1}},
  tx:async fn=>fn(),event:async()=>{events++},json:(_,status,body)=>{response={status,body}},
  exotel:async()=>{calls++;return {Sid:'CA12345678',From:'9876543210',To:'9876543211',DateCreated:started,Status:'completed'}}
 });
 const req={body:{sid:'CA12345678',confirmed:true}},u={role:'MANAGER'};
 assert.equal(await route(req,{},u,'/api/calls/1/reconcile','POST'),true);
 assert.equal(response.status,200);assert.equal(state.provider_sid,'CA12345678');assert.equal(events,1);
 await assert.rejects(route(req,{},u,'/api/calls/1/reconcile','POST'),e=>e.status===409);
 assert.equal(calls,1);
});
