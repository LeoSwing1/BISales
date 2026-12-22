import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeIP,trustedProxyIPs,clientAddress,createWorker} from '../server-runtime.mjs';
test('proxy headers are honored only from an explicitly trusted direct peer',()=>{
 const req={socket:{remoteAddress:'::ffff:172.30.80.2'},headers:{'x-forwarded-for':'192.0.2.5, 198.51.100.4'}};
 assert.equal(normalizeIP('::ffff:172.30.80.2'),'172.30.80.2');
 const trusted=trustedProxyIPs('172.30.80.2, ::1, 172.30.80.2');assert.deepEqual(trusted,['172.30.80.2','::1']);
 assert.equal(clientAddress(req,{trusted}),'198.51.100.4');
 assert.equal(clientAddress(req,{trusted:[]}),'172.30.80.2');
 req.headers['x-forwarded-for']='invalid';assert.equal(clientAddress(req,{trusted}),'172.30.80.2');
 assert.throws(()=>trustedProxyIPs('0.0.0.0/0'));
});
test('worker isolates failures and throttles housekeeping',async()=>{
 let time=1000;const calls=[],errors=[];
 const worker=createWorker({now:()=>time,housekeepingMs:300000,
  housekeeping:async()=>calls.push('housekeeping'),
  mail:async()=>{calls.push('mail');throw Error('offline')},
  provider:async()=>calls.push('provider'),push:async()=>calls.push('push'),onError:name=>errors.push(name)});
 await worker.tick();assert.deepEqual(calls,['housekeeping','mail','provider','push']);assert.deepEqual(errors,['mail']);
 assert.equal(worker.health().jobs.mail.status,'failed');assert.equal(worker.health().jobs.push.status,'ok');
 calls.length=0;time+=1000;await worker.tick();assert.deepEqual(calls,['mail','provider','push']);
 time+=300000;calls.length=0;await worker.tick();assert.equal(calls[0],'housekeeping');await worker.stop();assert.equal(await worker.tick(),false);
});
test('worker prevents overlap and waits for active work on shutdown',async()=>{
 let release;const gate=new Promise(r=>release=r);
 const worker=createWorker({housekeeping:()=>gate,mail:async()=>{},provider:async()=>{},push:async()=>{}});
 const running=worker.tick();assert.equal(await worker.tick(),false);
 let stopped=false;const stopping=worker.stop().then(()=>stopped=true);await Promise.resolve();assert.equal(stopped,false);
 release();await running;await stopping;assert.equal(stopped,true);assert.equal(await worker.tick(),false);
});
