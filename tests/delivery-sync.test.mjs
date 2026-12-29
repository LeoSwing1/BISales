import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mailService} from '../mail.mjs';
test('delivery sync checks only stored accepted references and never sends',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE email_outbox(id TEXT,status TEXT,provider_id TEXT,recipient TEXT,created_at TEXT,updated_at TEXT,error TEXT)');
 const now=new Date().toISOString(),insert=db.prepare('INSERT INTO email_outbox VALUES(?,?,?,?,?,?,?)');
 insert.run('a','ACCEPTED','<ref>','staff@example.test',now,new Date(Date.now()-7200000).toISOString(),'');
 insert.run('b','QUEUED','','other@example.test',now,now,'');
 const q=async(s,...a)=>db.prepare(s).all(...a),run=async(s,...a)=>db.prepare(s).run(...a);
 let calls=0;
 const mail=mailService({q,run},{BREVO_API_KEY:'test',BREVO_SENDER_EMAIL:'sender@example.test'},async(url,opt)=>{
  calls++;assert.equal(opt.method,undefined);assert.match(url,/statistics\/events/);
  return new Response(JSON.stringify({events:[{messageId:'<ref>',email:'staff@example.test',event:'delivered',date:now}]}));
 });
 try{
  assert.deepEqual(await mail.syncDelivery(),{configured:true,checked:1,delivered:1});
  assert.equal(calls,1);assert.equal(db.prepare("SELECT status FROM email_outbox WHERE id='a'").get().status,'DELIVERED');
  assert.equal(db.prepare("SELECT status FROM email_outbox WHERE id='b'").get().status,'QUEUED');
 }finally{db.close()}
});
