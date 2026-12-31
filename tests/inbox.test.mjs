import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openDatabase} from '../database.mjs';
import {inboxService} from '../inbox.mjs';
import {mailService} from '../mail.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
test('inbox delivery works without email, is scoped to active users and deduplicates retries',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'bi-inbox-')),old={...process.env};let db;
 try{
  process.env.BI_DATABASE_MODE='sqlite';process.env.DATABASE_URL='';process.env.BI_DB_PATH=join(dir,'test.db');
  db=await openDatabase(root);
  await db.run('INSERT INTO users(username,name,pass,role,active) VALUES(?,?,?,?,?)','a','A','x','ASSOCIATE',1);
  await db.run('INSERT INTO users(username,name,pass,role,active) VALUES(?,?,?,?,?)','b','B','x','ASSOCIATE',0);
  const inbox=inboxService(db);
  assert.equal(await inbox.send(1,'FOLLOW_UP',42,'Scheduled callback'),true);
  assert.equal(await inbox.send(1,'FOLLOW_UP',42,'Scheduled callback'),false);
  assert.equal(await inbox.send(2,'FOLLOW_UP',42,'Scheduled callback'),false);
  assert.equal(await inbox.send(1,'RESET',42,'Secret'),false);
  const mail=mailService(db,{});
  assert.equal(await mail.queue(1,'AUDIT',5,'Quality review completed','Private details'),null);
  const rows=await db.q('SELECT user_id,kind,message FROM notifications ORDER BY id');
  assert.deepEqual(rows.map(r=>[r.user_id,r.kind]),[[1,'FOLLOW_UP'],[1,'AUDIT']]);
  assert.doesNotMatch(rows[1].message,/Private details/);
 }finally{if(db)await db.close();for(const k of ['BI_DATABASE_MODE','DATABASE_URL','BI_DB_PATH'])if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];rmSync(dir,{recursive:true,force:true})}
});
test('account menu and mobile navigation retain readable selected states',()=>{
 const app=readFileSync(join(root,'public/app.js'),'utf8'),css=readFileSync(join(root,'public/style.css'),'utf8');
 assert.match(app,/function accountMenu\(\)/);assert.match(app,/account-popover/);
 assert.match(app,/Send test alert/);assert.match(app,/registration\.showNotification/);
 assert.match(css,/\.mobile-nav button\.active[^\n]*color:#fff7ee/);
 assert.match(css,/\.workspace-menu \.nav-link\.active[^\n]*color:var\(--ink\)/);
});
