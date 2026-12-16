import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {openDatabase} from '../database.mjs';
import {productivity,dayBounds,istDay} from '../productivity.mjs';
import {mailService} from '../mail.mjs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
const root=fileURLToPath(new URL('../',import.meta.url));
test('IST day boundaries and leap-day validation',()=>{
 assert.deepEqual(dayBounds('2026-12-16'),['2026-12-15T18:30:00.000Z','2026-12-16T18:30:00.000Z']);
 assert.equal(istDay(Date.parse('2026-12-15T18:30:00Z')),'2026-12-16');
 assert.throws(()=>dayBounds('2026-02-29'),/Invalid/);assert.doesNotThrow(()=>dayBounds('2028-02-29'));
});
test('additive upgrade preserves old CRM rows; scheduled performance and overdue-call emails deduplicate',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'bi-prod-')),path=join(dir,'old.db');
 const prev={mode:process.env.BI_DATABASE_MODE,path:process.env.BI_DB_PATH,url:process.env.DATABASE_URL};let db;
 try{
  process.env.BI_DATABASE_MODE='sqlite';process.env.BI_DB_PATH=path;delete process.env.DATABASE_URL;
  const old=new DatabaseSync(path);old.exec(readFileSync(join(root,'schema.sqlite.sql'),'utf8').split('-- v0.7 employee productivity')[0]);
  old.prepare("INSERT INTO users(id,username,name,pass,role) VALUES(1,'admin','Admin','existing-hash','ADMIN')").run();old.prepare("INSERT INTO teams(id,name) VALUES(1,'Team')").run();old.prepare("INSERT INTO users(id,username,name,pass,role,team_id) VALUES(2,'agent','Associate','existing-agent-hash','ASSOCIATE',1)").run();
  old.prepare("INSERT INTO leads(id,business,phone,owner_id,team_id,created_at,updated_at) VALUES(1,'Existing lead','+919876500001',2,1,'2026-12-14T03:00:00.000Z','2026-12-14T03:00:00.000Z')").run();old.close();
  db=await openDatabase(root);assert.equal((await db.one('SELECT pass FROM users WHERE id=1')).pass,'existing-hash');assert.equal((await db.one('SELECT business FROM leads WHERE id=1')).business,'Existing lead');
  await db.run('UPDATE users SET email=? WHERE id=?','admin@example.test',1);await db.run('UPDATE users SET email=? WHERE id=?','agent@example.test',2);
  const now=()=>new Date().toISOString(),mail=mailService(db,{}),check=(ok,msg,status=400)=>{if(!ok)throw Object.assign(new Error(msg),{status})};
  const svc=productivity({...db,now,check,str:v=>String(v??''),num:Number,high:u=>['ADMIN','MANAGER'].includes(u.role),event:async(u,action,lead,call,detail={})=>db.run('INSERT INTO events(actor_id,action,lead_id,call_id,detail,created_at) VALUES(?,?,?,?,?,?)',u.id,action,lead,call,JSON.stringify(detail),now()),hash:s=>createHash('sha256').update(s).digest('hex'),mail,databaseMode:'sqlite'});
  const day='2026-12-14';await db.run('INSERT INTO daily_workdays(agent_id,day,target) VALUES(?,?,?)',2,day,30);
  await db.run("INSERT INTO calls(lead_id,agent_id,team_id,started_at,mode) VALUES(?,?,?,?,?)",1,2,1,new Date(Date.now()-3600000).toISOString(),'MANUAL');
  await svc.dailyEmails(day);await svc.dailyEmails(day);assert.equal((await db.one("SELECT count(*) n FROM email_outbox WHERE kind='PRODUCTIVITY_SUMMARY'")).n,1);assert.equal((await db.one("SELECT count(*) n FROM email_outbox WHERE kind='PRODUCTIVITY_REVIEW'")).n,1);
  await svc.incompleteAlerts();await svc.incompleteAlerts();assert.equal((await db.one("SELECT count(*) n FROM events WHERE action='INCOMPLETE_CALL_ALERT'")).n,1);assert.equal((await db.one("SELECT count(*) n FROM notifications")).n,2);assert.equal((await db.one("SELECT count(*) n FROM email_outbox WHERE kind='INCOMPLETE_CALL'")).n,2);
  await db.run('INSERT INTO workday_exceptions(agent_id,day,reason,updated_by,updated_at) VALUES(?,?,?,?,?)',2,'2026-12-15','Approved absence',1,now());await svc.dailyEmails('2026-12-15');assert.equal((await db.one("SELECT count(*) n FROM email_outbox WHERE kind='PRODUCTIVITY_SUMMARY'")).n,1);
 }finally{await db?.close();for(const [k,v] of [['BI_DATABASE_MODE',prev.mode],['BI_DB_PATH',prev.path],['DATABASE_URL',prev.url]]){if(v===undefined)delete process.env[k];else process.env[k]=v}rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100})}
});
test('productivity UI exposes explicit availability, team comparison, safe live updates and daily report controls',()=>{
 const source=readFileSync(join(root,'public/app.js'),'utf8'),empty={addEventListener(){}};const context={document:{querySelector:()=>empty,getElementById:()=>null,addEventListener(){}},setInterval(){},clearInterval(){},setTimeout(){},clearTimeout(){}};
 const html=runInNewContext(source.slice(0,source.lastIndexOf('(async()=>{showLoading'))+`\nme={id:1,role:'ASSOCIATE'};presencePanel()+productivityRows({agents:[{id:1,name:'Agent',online_devices:1,availability:'ON_BREAK',connected:3,target:30,attempts:5,entries:6,submitted_at:'2026-12-16T00:00:00Z'}]})`,context);
 for(const value of ['prodstatus:AVAILABLE','prodstatus:ON_BREAK','prodstatus:OFF_DUTY','3/30','proddetail:1','Submitted'])assert.ok(html.includes(value),value);
 assert.match(source,/data-form="prodsubmit"/);assert.match(source,/Monthly performance calendar/);assert.match(source,/liveRoot\.replaceChildren/);assert.match(source,/data-desk-cross-device/);
});
