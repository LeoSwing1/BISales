import {test,before,after} from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
let processRef,base,dir;const pwd='Test-only-password-123';let admin,agent,auditor,other,leadId,callId;
before(async()=>{dir=mkdtempSync(join(tmpdir(),'bi-sales-test-'));processRef=spawn(process.execPath,['--import','./tests/mock-brevo.mjs','server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:'0',HOST:'127.0.0.1',BI_DB_PATH:join(dir,'test.db'),BI_TEST_CAPTURE:join(dir,'test-mail.txt'),BI_ADMIN_PASSWORD:pwd,BI_ADMIN_USERNAME:'admin',EXOTEL_ENABLED:'false',BREVO_API_KEY:'test-only',BREVO_SENDER_EMAIL:'sender@example.test',DATABASE_URL:'',BI_DATABASE_MODE:'sqlite',TRANSCRIPTION_ENABLED:'false',BI_WORKER_ENABLED:'false'},stdio:['ignore','pipe','pipe']});await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Server start timeout')),10000);processRef.stdout.on('data',d=>{const x=d.toString().match(/http:\/\/127\.0\.0\.1:\d+/);if(x){base=x[0];clearTimeout(timer);resolve()}});processRef.stderr.on('data',d=>{if(!d.toString().includes('ExperimentalWarning'))console.error(d.toString())});processRef.on('exit',c=>{clearTimeout(timer);reject(new Error('Server exited '+c))})})});
after(async()=>{
  if (processRef && processRef.exitCode === null && processRef.signalCode === null) {
    // Wait for the child to release its SQLite file handles, especially on Windows.
    const closed = new Promise(resolve => processRef.once('close', resolve));
    processRef.kill();
    await closed;
  }
  if (dir) rmSync(dir, {recursive:true, force:true, maxRetries:10, retryDelay:100});
});
async function request(path,{cookie,method='GET',body,headers={}}={}){const r=await fetch(base+'/api'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}}
async function login(username){const r=await request('/login',{method:'POST',body:{username,password:pwd}});assert.equal(r.status,200);return r.cookie}
const send=(cookie,path,body,method='POST')=>request(path,{cookie,method,body});const get=(cookie,path)=>request(path,{cookie});
test('1. authentication, team accounts, role enforcement',async()=>{assert.equal((await get(null,'/leads')).status,401);admin=await login('admin');const a=await send(admin,'/teams',{name:'Team North'}),b=await send(admin,'/teams',{name:'Team South'});assert.equal(a.status,201);assert.equal(b.status,201);for(const [username,role,team_id] of [['agent','ASSOCIATE',a.data.id],['auditor','AUDITOR',a.data.id],['other','ASSOCIATE',b.data.id]])assert.equal((await send(admin,'/users',{name:username,username,role,team_id,password:pwd})).status,201);agent=await login('agent');auditor=await login('auditor');other=await login('other');assert.equal((await send(agent,'/teams',{name:'Forbidden'})).status,403);assert.equal((await send(auditor,'/leads',{business:'Forbidden',phone:'9876543210'})).status,403)});
test('2. lead import, normalized duplicate detection, team isolation',async()=>{const r=await send(agent,'/leads',{business:'Example Store',phone:'9876543210',eligible:true,tags:'Retail'});assert.equal(r.status,201);leadId=r.data.id;assert.equal((await send(agent,'/leads',{business:'Duplicate',phone:'+91 9876543210'})).status,409);assert.equal((await get(other,'/leads/'+leadId)).status,404);assert.equal((await get(auditor,'/leads/'+leadId)).status,200);const result=await send(agent,'/leads/import',{rows:[{business:'Example Store',phone:'9876543210'},{business:'Another',phone:'9876543211'}]});assert.equal(result.data.added,1);assert.equal(result.data.errors.length,1);assert.equal((await get(agent,'/leads?tag=Retail')).data.total,1)});
test('3. mandatory call lock and eligibility',async()=>{const l=(await get(agent,'/leads?q=Another')).data.rows[0];assert.equal((await send(agent,'/calls',{lead_id:l.id})).status,403);assert.equal((await send(agent,'/calls',{lead_id:leadId,mode:'EXOTEL'})).status,503);const r=await send(agent,'/calls',{lead_id:leadId,mode:'MANUAL',record_consent:true});assert.equal(r.status,201);callId=r.data.id;assert.equal((await send(agent,'/calls',{lead_id:leadId})).status,409);assert.equal((await send(agent,`/calls/${callId}/disposition`,{outcome:'CONNECTED',classification:'HOT'})).status,400);assert.equal((await send(auditor,`/calls/${callId}/disposition`,{outcome:'NO_ANSWER',remarks:'No answer'})).status,403);assert.equal((await get(other,`/calls/${callId}`)).status,404)});
test('4. live notes, details, classification and follow-up',async()=>{assert.equal((await send(agent,`/calls/${callId}/notes`,{customer_voice:'Needs a website',associate_voice:'Offered demo'})).status,200);assert.equal((await send(agent,`/leads/${leadId}`,{contact:'Customer',budget:'20000'},'PATCH')).status,200);assert.equal((await send(agent,`/calls/${callId}/disposition`,{outcome:'CONNECTED',classification:'HOT',customer_voice:'Needs a website',associate_voice:'Offered demo',duration:85,tags:'Website,Demo',follow_up:'2027-01-01T10:00:00+05:30'})).status,200);assert.equal((await get(agent,'/leads/'+leadId)).data.status,'HOT');assert.equal((await get(agent,'/leads?tag=Website')).data.total,1);assert.equal((await get(agent,'/calls?mine_open=1')).data.total,0)});
test('5. private recording upload, range playback, cross-team protection',async()=>{const wav=Buffer.from('RIFF0000WAVEfmt test audio fixture');const url=base+`/api/calls/${callId}/recording`;let r=await fetch(url+'?name=sample.wav',{method:'PUT',headers:{Cookie:agent,'Content-Type':'audio/wav'},body:wav});assert.equal(r.status,200);r=await fetch(url,{headers:{Cookie:auditor,Range:'bytes=0-3'}});assert.equal(r.status,206);assert.equal(await r.text(),'RIFF');r=await fetch(url,{headers:{Cookie:other}});assert.equal(r.status,404);r=await fetch(url+'?name=overwrite.wav',{method:'PUT',headers:{Cookie:agent,'Content-Type':'audio/wav'},body:wav});assert.equal(r.status,409)});
test('6. audit scores, quality tags and mentions',async()=>{const scores={opening:8,communication:12,requirements:18,knowledge:13,objections:11,professionalism:9,closing:9,documentation:5};assert.equal((await send(agent,`/calls/${callId}/audit`,{scores,remarks:'Self audit'})).status,403);const r=await send(auditor,`/calls/${callId}/audit`,{scores,remarks:'Good opening',quality_tags:'Coaching'});assert.equal(r.status,201);assert.equal(r.data.total,85);assert.equal((await get(auditor,'/calls?tag=Coaching')).data.total,1);assert.equal((await get(auditor,'/calls?pending=1')).data.total,0);assert.equal((await send(auditor,`/calls/${callId}/comments`,{body:'@agent review this @other',at_second:12})).status,201);assert.equal((await get(agent,'/notifications')).data.length,2);assert.equal((await get(other,'/notifications')).data.length,0)});
test('7. unsuccessful calls, DNC and sale approval permissions',async()=>{let r=await send(agent,'/calls',{lead_id:leadId});assert.equal(r.status,201);let id=r.data.id;assert.equal((await send(agent,`/calls/${id}/disposition`,{outcome:'NO_ANSWER'})).status,400);assert.equal((await send(agent,`/calls/${id}/disposition`,{outcome:'NO_ANSWER',remarks:'No answer',duration:0})).status,200);r=await send(agent,'/calls',{lead_id:leadId});assert.equal(r.status,201);id=r.data.id;assert.equal((await send(agent,`/calls/${id}/disposition`,{outcome:'CONNECTED',classification:'SALE_PENDING',customer_voice:'Accepted',associate_voice:'Sent details',duration:50})).status,200);assert.equal((await send(agent,`/leads/${leadId}`,{status:'SALE'},'PATCH')).status,403);assert.equal((await send(admin,`/leads/${leadId}`,{status:'SALE'},'PATCH')).status,200);assert.equal((await send(agent,`/leads/${leadId}`,{dnc:true},'PATCH')).status,200);assert.equal((await send(agent,'/calls',{lead_id:leadId})).status,403)});
test('8. dashboard scope, session revocation and cross-origin protection',async()=>{assert.equal((await get(other,'/dashboard')).data.leads,0);assert.equal((await get(admin,'/dashboard')).data.leads,2);const all=(await get(admin,'/users')).data;const id=all.find(x=>x.username==='other').id;assert.equal((await send(admin,`/users/${id}`,{active:false},'PATCH')).status,200);assert.equal((await get(other,'/me')).status,401);assert.equal((await request('/teams',{cookie:admin,method:'POST',body:{name:'Injected'},headers:{Origin:'https://evil.example'}})).status,403)});
test('9. manager and TL scope, assignment and call restrictions',async()=>{const ts=(await get(admin,'/teams')).data;const north=ts.find(t=>t.name==='Team North').id,south=ts.find(t=>t.name==='Team South').id;assert.equal((await send(admin,'/users',{name:'TL North',username:'tl_north',role:'TL',team_id:north,password:pwd})).status,201);assert.equal((await send(admin,'/users',{name:'Manager',username:'manager',role:'MANAGER',team_id:north,password:pwd})).status,201);const tl=await login('tl_north'),manager=await login('manager');const l=await send(manager,'/leads',{business:'North business',phone:'9876543212',team_id:north});assert.equal(l.status,201);assert.equal((await get(manager,'/leads/'+l.data.id)).data.team_id,north);const foreign=await send(admin,'/leads',{business:'South scoped business',phone:'9876543213',team_id:south});assert.equal(foreign.status,201);assert.equal((await get(tl,'/leads/'+foreign.data.id)).status,404);assert.equal((await get(manager,'/leads/'+foreign.data.id)).status,404);assert.equal((await get(manager,'/leads/'+leadId)).status,200);assert.equal((await get(tl,'/calls/'+callId)).status,200);assert.equal((await send(tl,'/leads/'+leadId,{owner_id:(await get(admin,'/users')).data.find(x=>x.username==='other').id},'PATCH')).status,403);assert.equal((await send(manager,'/users',{name:'Not allowed'})).status,403)});

test('10. bulk allocation is role scoped and protects open calls',async()=>{const a=(await get(admin,'/users')).data.find(x=>x.username==='agent');const lead=(await get(agent,'/leads?q=Another')).data.rows[0];assert.equal((await send(agent,'/allocation',{ids:[lead.id],owners:[a.id]})).status,403);const north=(await get(admin,'/teams')).data.find(t=>t.name==='Team North').id;const r=await send(admin,'/leads',{business:'Allocation test',phone:'9876543290',team_id:north,eligible:true});assert.equal(r.status,201);assert.equal((await send(admin,'/allocation',{ids:[r.data.id],owners:[a.id]})).data.assigned,1);assert.equal((await get(agent,'/leads/'+r.data.id)).status,200);const c=await send(agent,'/calls',{lead_id:r.data.id});assert.equal(c.status,201);assert.deepEqual((await send(admin,'/allocation',{ids:[r.data.id],owners:[a.id]})).data.skipped,[r.data.id]);assert.equal((await send(agent,`/calls/${c.data.id}/disposition`,{outcome:'CONNECTED',classification:'SALE_PENDING',customer_voice:'Agreed',associate_voice:'Sent agreement',duration:100})).status,200);globalThis.verifiedLead=r.data.id;globalThis.agentId=a.id});
test('11. verified sale, monthly target, commission and CSV reports',async()=>{const month=new Date(Date.now()+19800000).toISOString().slice(0,7);assert.equal((await send(agent,'/targets',{agent_id:globalThis.agentId,month})).status,403);assert.equal((await send(admin,'/targets',{agent_id:globalThis.agentId,month,call_target:100,sale_target:15,revenue_paise:22500000,rate_bps:1000})).status,200);const payload={lead_id:globalThis.verifiedLead,amount_paise:1500000,rate_bps:1200,reference:'Test agreement'};assert.equal((await send(agent,'/sales',payload)).status,403);assert.equal((await send(admin,'/sales',payload)).status,201);assert.equal((await send(admin,'/sales',payload)).status,409);const d=(await get(agent,'/reports?period=month')).data;assert.equal(d.associates.length,1);assert.equal(d.associates[0].sales,1);assert.equal(d.associates[0].commission_paise,180000);assert.equal(d.associates[0].sale_target,15);assert.deepEqual(d.auditors,[]);const qa=(await get(auditor,'/reports?period=month')).data;assert.equal(qa.auditors[0].audits,1);const r=await fetch(base+'/api/reports?period=day&format=csv',{headers:{Cookie:agent}});assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/text\/csv/);assert.match(await r.text(),/180000/);assert.equal((await get(agent,'/reports?period=invalid')).status,400)});
test('12. reminders are idempotent, scoped and disappear after rescheduling',async()=>{const l=(await get(agent,'/leads?q=Another')).data.rows[0];const due='2020-01-01T08:00:00.000Z';assert.equal((await send(agent,'/leads/'+l.id,{follow_up:due},'PATCH')).status,200);let r=await get(agent,'/reminders');assert.equal(r.data.length,1);const id=r.data[0].id;assert.equal((await get(agent,'/reminders')).data.length,1);assert.equal((await get(admin,'/reminders')).data.length,0);assert.equal((await send(agent,'/reminders/read',{id})).status,200);assert.equal((await get(agent,'/reminders')).data[0].seen,1);assert.equal((await send(agent,'/leads/'+l.id,{follow_up:null},'PATCH')).status,200);assert.equal((await get(agent,'/reminders')).data.length,0)});
test('13. transcript requires consent, configured provider and call access',async()=>{assert.equal((await send(agent,`/calls/${callId}/transcript`,{authorized:false})).status,400);assert.equal((await send(agent,`/calls/${callId}/transcript`,{authorized:true})).status,503);assert.equal((await send(auditor,`/calls/${callId}/transcript`,{authorized:true})).status,503);assert.equal((await get(agent,`/calls/${callId}`)).data.transcript,null)});
test('14. concurrent call attempts cannot open duplicate records',async()=>{const l=(await get(agent,'/leads?q=Another')).data.rows[0];assert.equal((await send(agent,'/leads/'+l.id,{eligible:true},'PATCH')).status,403);assert.equal((await send(admin,'/leads/'+l.id,{eligible:true},'PATCH')).status,200);const rs=await Promise.all([send(agent,'/calls',{lead_id:l.id}),send(agent,'/calls',{lead_id:l.id})]);assert.deepEqual(rs.map(r=>r.status).sort(),[201,409]);const id=rs.find(r=>r.status===201).data.id;const ds=await Promise.all([send(agent,`/calls/${id}/disposition`,{outcome:'NO_ANSWER',remarks:'No answer'}),send(agent,`/calls/${id}/disposition`,{outcome:'NO_ANSWER',remarks:'No answer'})]);assert.equal(ds.filter(r=>r.status===200).length,1)});

test('15. operational queue filters by eligibility, stage, schedule and role',async()=>{assert.equal((await get(auditor,'/queue')).status,403);const a=await send(agent,'/leads',{business:'Queue ready',phone:'9876543291',eligible:true});const b=await send(agent,'/leads',{business:'Queue blocked',phone:'9876543292',eligible:false});const c=await send(agent,'/leads',{business:'Queue future',phone:'9876543293',eligible:true});assert.equal((await send(agent,`/leads/${c.data.id}`,{follow_up:'2099-01-01T10:00:00+05:30'},'PATCH')).status,200);let rows=(await get(agent,'/queue')).data.rows;assert.ok(rows.some(x=>x.id===a.data.id));assert.ok(!rows.some(x=>[b.data.id,c.data.id].includes(x.id)));const call=await send(agent,'/calls',{lead_id:a.data.id});assert.equal(call.status,201);assert.ok(!(await get(agent,'/queue')).data.rows.some(x=>x.id===a.data.id));assert.equal((await get(agent,'/floor')).status,403);assert.ok((await get(auditor,'/floor')).data.rows.some(x=>x.id===call.data.id));assert.equal((await send(agent,`/calls/${call.data.id}/disposition`,{outcome:'CONNECTED',classification:'FROZEN',customer_voice:'Not now',associate_voice:'Understood',duration:5})).status,200);assert.ok(!(await get(agent,'/queue')).data.rows.some(x=>x.id===a.data.id));assert.ok(!(await get(auditor,'/floor')).data.rows.some(x=>x.id===call.data.id));const board=(await get(agent,'/pipeline')).data;assert.ok(board.find(x=>x.status==='FROZEN').rows.some(x=>x.id===a.data.id));assert.equal((await get(null,'/pipeline')).status,401);});
test('16. initial HTML has visible startup content and serves cache-busted assets',async()=>{const html=await (await fetch(base+'/')).text();assert.match(html,/Opening your workspace/);assert.ok(html.includes('app.js?v='+version)&&html.includes('style.css?v='+version),'asset tokens must match the package version so a release busts the cache');const js=await fetch(base+'/app.js?v=4');assert.equal(js.status,200);assert.match(js.headers.get('content-type'),/javascript/);assert.match(await js.text(),/async function boot/);assert.equal((await fetch(base+'/style.css?v=4')).status,200)});
let phase4Lead,phase4Campaign,phase4Call,phase4Coaching;
test('17. structured intake validates evidence, captures services and blocks duplicate data',async()=>{const b={business:'Structured prospect',phone:'9876543295',email:'test@example.invalid',source:'REFERRAL',source_ref:'Referral test fixture',verification:'VERIFIED',decision_maker:'OWNER',services:['WEBSITE','CRM'],eligible:true,contact_basis:'Documented permission'};assert.equal((await send(agent,'/procurement',{...b,contact_basis:''})).status,403);assert.equal((await send(auditor,'/procurement',b)).status,403);assert.equal((await send(agent,'/procurement',b)).status,403);const intake={...b,verification:'UNVERIFIED',eligible:false};const r=await send(agent,'/procurement',intake);assert.equal(r.status,201);phase4Lead=r.data.id;assert.equal((await send(agent,'/procurement',intake)).status,409);assert.equal((await get(agent,'/procurement')).data[0].lead_id,phase4Lead);assert.equal((await get(agent,'/leads/'+phase4Lead)).data.procurement.verification,'UNVERIFIED');assert.equal((await send(admin,'/procurement/'+phase4Lead+'/verify',{verification:'VERIFIED',eligible:true,contact_basis:'Documented permission'})).status,200)});
test('18. campaigns enforce roles, pause dialling and preserve original call script',async()=>{const team=(await get(admin,'/teams')).data.find(t=>t.name==='Team North').id;const b={team_id:team,name:'Website outreach',script:'Original script',goal:'Website services'};assert.equal((await send(agent,'/campaigns',b)).status,403);const r=await send(admin,'/campaigns',b);assert.equal(r.status,201);phase4Campaign=r.data.id;assert.equal((await send(agent,`/leads/${phase4Lead}/campaign`,{campaign_id:phase4Campaign})).status,403);assert.equal((await send(admin,`/leads/${phase4Lead}/campaign`,{campaign_id:phase4Campaign})).status,200);assert.equal((await get(agent,'/campaigns')).data[0].leads,1);assert.equal((await send(admin,`/campaigns/${phase4Campaign}`,{...b,state:'PAUSED'},'PATCH')).status,200);assert.ok(!(await get(agent,'/queue')).data.rows.some(x=>x.id===phase4Lead));assert.equal((await send(agent,'/calls',{lead_id:phase4Lead})).status,409);assert.equal((await send(admin,`/campaigns/${phase4Campaign}`,{...b,state:'ACTIVE'},'PATCH')).status,200);const c=await send(agent,'/calls',{lead_id:phase4Lead});assert.equal(c.status,201);phase4Call=c.data.id;assert.equal((await send(admin,`/campaigns/${phase4Campaign}`,{...b,script:'New script',state:'ACTIVE'},'PATCH')).status,200);assert.equal((await get(agent,`/calls/${phase4Call}`)).data.campaign.script,'Original script');assert.equal((await send(agent,`/calls/${phase4Call}/disposition`,{outcome:'CONNECTED',classification:'WARM',customer_voice:'Interested',associate_voice:'Sent plan'})).status,200)});
test('19. critical coaching requires independent reviewer, acknowledgement and closure',async()=>{const b={severity:'CRITICAL',category:'DOCUMENTATION',feedback:'Verify the stated requirement'};assert.equal((await send(agent,`/calls/${phase4Call}/coaching`,b)).status,403);const r=await send(auditor,`/calls/${phase4Call}/coaching`,b);assert.equal(r.status,201);phase4Coaching=r.data.id;assert.equal((await send(auditor,`/coaching/${phase4Coaching}`,{action:'CLOSE'})).status,403);assert.equal((await send(agent,`/coaching/${phase4Coaching}`,{action:'ACK',note:'Confirm requirements'})).status,200);assert.equal((await send(agent,`/coaching/${phase4Coaching}`,{action:'CLOSE'})).status,403);assert.equal((await send(auditor,`/coaching/${phase4Coaching}`,{action:'CLOSE'})).status,200);assert.equal((await get(agent,'/coaching')).data[0].status,'CLOSED')});
test('20. communications are consented drafts and explicit external-send records only',async()=>{const b={channel:'EMAIL',message:'Sample follow-up',authorized:true};assert.equal((await send(agent,`/leads/${phase4Lead}/communications`,{...b,authorized:false})).status,403);const r=await send(agent,`/leads/${phase4Lead}/communications`,b);assert.equal(r.status,201);assert.equal((await get(agent,`/leads/${phase4Lead}/communications`)).data[0].status,'DRAFT');assert.equal((await send(auditor,`/communications/${r.data.id}/confirm`,{confirmed:true,reference:'Test'})).status,403);assert.equal((await send(agent,`/communications/${r.data.id}/confirm`,{confirmed:true,reference:'Test external reference'})).status,200);assert.equal((await get(agent,`/leads/${phase4Lead}/communications`)).data[0].status,'MANUALLY_CONFIRMED');assert.equal((await send(agent,`/communications/${r.data.id}/confirm`,{confirmed:true,reference:'Again'})).status,400)});
test('21. commission payouts require manager and cannot be recorded twice',async()=>{const rows=(await get(agent,'/commissions')).data;assert.equal(rows.length,1);const id=rows[0].id;assert.equal(rows[0].commission_paise,180000);assert.equal((await get(auditor,'/commissions')).status,403);const b={confirmed:true,reference:'Test payout reference'};assert.equal((await send(agent,`/commissions/${id}/payout`,b)).status,403);assert.equal((await send(admin,`/commissions/${id}/payout`,b)).status,201);assert.equal((await send(admin,`/commissions/${id}/payout`,b)).status,409);assert.equal((await get(agent,'/commissions')).data[0].paid_paise,180000)});
test('22. speaker review keeps original transcript and prohibits unverified mono identity',async()=>{const {DatabaseSync}=await import('node:sqlite');const db=new DatabaseSync(join(dir,'test.db'));try{db.prepare('INSERT INTO transcripts(call_id,status,segments,updated_at) VALUES(?,?,?,?)').run(phase4Call,'DONE',JSON.stringify([{speaker:'A',text:'Hello'},{speaker:'B',text:'Interested'}]),new Date().toISOString());const b={mapping:{A:'ASSOCIATE',B:'CUSTOMER'},confirmed:true};assert.equal((await send(agent,`/calls/${phase4Call}/speaker-review`,b)).status,403);assert.equal((await send(auditor,`/calls/${phase4Call}/speaker-review`,{...b,confirmed:false})).status,400);assert.equal((await send(auditor,`/calls/${phase4Call}/speaker-review`,b)).status,200);const c=(await get(agent,`/calls/${phase4Call}`)).data;assert.deepEqual(JSON.parse(c.speaker_review.mapping),b.mapping);assert.equal(JSON.parse(c.transcript.segments)[0].speaker,'A');db.prepare('UPDATE transcripts SET segments=? WHERE call_id=?').run(JSON.stringify([{speaker:'Unidentified',text:'Mono'}]),phase4Call);assert.equal((await send(auditor,`/calls/${phase4Call}/speaker-review`,{confirmed:true,mapping:{Unidentified:'CUSTOMER'}})).status,400)}finally{db.close()}});
test('23. health endpoint and restricted campaign visibility',async()=>{assert.equal((await get(null,'/health')).data.version,JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version);const team=(await get(admin,'/teams')).data.find(t=>t.name==='Team South').id;const r=await send(admin,'/campaigns',{team_id:team,name:'South campaign',script:'South script'});assert.equal(r.status,201);assert.ok(!(await get(agent,'/campaigns')).data.some(c=>c.id===r.data.id));assert.equal((await send(admin,`/leads/${phase4Lead}/campaign`,{campaign_id:r.data.id})).status,409)});
test('24. structured prospect clearance requires documented supervisor review after intake',async()=>{const r=await send(agent,'/procurement',{business:'Unverified intake',phone:'9876543296',source:'PUBLIC_BUSINESS',source_ref:'Test listing',verification:'UNVERIFIED',decision_maker:'UNKNOWN',services:['POS']});assert.equal(r.status,201);const id=r.data.id;assert.equal((await send(agent,`/leads/${id}`,{eligible:true},'PATCH')).status,403);const b={verification:'VERIFIED',contact_basis:'Permission documented',eligible:true};assert.equal((await send(agent,`/procurement/${id}/verify`,b)).status,403);assert.equal((await send(admin,`/procurement/${id}/verify`,b)).status,200);assert.equal((await get(agent,`/leads/${id}`)).data.eligible,1)});

test('25. Brevo send requires consent and scope, stores acceptance and blocks duplicate requests',async()=>{const lead=await send(agent,'/leads',{business:'Email test',phone:'9876543297',email:'customer@example.test',eligible:true});assert.equal(lead.status,201);const d=await send(agent,`/leads/${lead.data.id}/communications`,{channel:'EMAIL',message:'Requested proposal',authorized:true});assert.equal(d.status,201);const path=`/communications/${d.data.id}/send-email`,b={subject:'Requested proposal',confirmed:true};assert.equal((await send(agent,path,{...b,confirmed:false})).status,400);assert.equal((await send(auditor,path,b)).status,403);const results=await Promise.all([send(agent,path,b),send(agent,path,b)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);const row=(await get(agent,`/leads/${lead.data.id}/communications`)).data[0];assert.equal(row.status,'ACCEPTED');assert.equal(row.reference,'mock-message-id')});
test('26. Brevo errors distinguish definite refusal from uncertain acceptance',async()=>{const lead=await send(agent,'/leads',{business:'Email test error',phone:'9876543298',email:'customer@example.test',eligible:true});for(const [subject,status] of [['reject','DRAFT'],['uncertain','SEND_UNCERTAIN']]){const d=await send(agent,`/leads/${lead.data.id}/communications`,{channel:'EMAIL',message:'Requested details',authorized:true});assert.equal((await send(agent,`/communications/${d.data.id}/send-email`,{subject,confirmed:true})).status,502);assert.equal((await get(agent,`/leads/${lead.data.id}/communications`)).data[0].status,status)}});

test('27. employee email invitation, restricted outbox, forgot-password generic response',async()=>{const north=(await get(admin,'/teams')).data.find(t=>t.name==='Team North').id;const r=await send(admin,'/users',{username:'invitee',name:'Invitee',email:'customer@example.test',role:'ASSOCIATE',team_id:north,invite:true});assert.equal(r.status,201);assert.equal(r.data.email_accepted,true);assert.equal((await get(agent,'/email/outbox')).status,403);let out=(await get(admin,'/email/outbox')).data;assert.ok(out.some(x=>x.kind==='WELCOME'&&x.status==='ACCEPTED'));assert.ok(out.every(x=>!('context' in x)));const a=await send(null,'/auth/forgot',{email:'customer@example.test'}),b=await send(null,'/auth/forgot',{email:'missing@example.test'});assert.equal(a.status,200);assert.deepEqual(a.data,b.data);assert.equal((await send(null,'/auth/reset',{token:'a'.repeat(64),password:pwd})).status,400);assert.equal((await get(null,'/jobs/email')).status,401);assert.equal((await send(agent,'/email/run',{})).status,403);assert.equal((await send(admin,'/email/run',{})).status,200)});
test('28. admin can update registered staff email; assignment queues notification',async()=>{const a=(await get(admin,'/users')).data.find(x=>x.username==='agent');assert.equal((await send(admin,'/users/'+a.id,{email:'agent@example.test'},'PATCH')).status,200);assert.equal((await send(agent,'/users/'+a.id,{email:'bad@example.test'},'PATCH')).status,403);const lead=await send(admin,'/leads',{business:'Email assignment test',phone:'9876543300',owner_id:a.id});assert.equal(lead.status,201);const out=(await get(admin,'/email/outbox')).data;assert.ok(out.some(x=>x.kind==='ALLOCATION'&&x.recipient==='agent@example.test'&&x.status==='QUEUED'))});

test('29. full forgot-password HTTP workflow resets password, creates a new session and rejects reused links',async()=>{const newPassword='New-fixture-password-456';const r=await send(null,'/auth/forgot',{email:'customer@example.test'});assert.equal(r.status,200);const raw=readFileSync(join(dir,'test-mail.txt'),'utf8').match(/#reset=([a-f0-9]{64})/)[1];assert.equal((await send(null,'/auth/reset',{token:raw,password:newPassword})).status,200);assert.equal((await send(null,'/auth/reset',{token:raw,password:pwd})).status,400);const login=await send(null,'/login',{username:'invitee',password:newPassword});assert.equal(login.status,200);assert.equal((await get(login.cookie,'/me')).data.username,'invitee');assert.equal((await send(null,'/login',{username:'invitee',password:pwd})).status,401)});

test('30. customer email delivery lookup requires authorized actor and records provider event',async()=>{const l=(await get(agent,'/leads?q=Email test')).data.rows.find(x=>x.business==='Email test');const rows=(await get(agent,'/leads/'+l.id+'/communications')).data;const r=rows.find(x=>x.status==='ACCEPTED');const path='/communications/'+r.id+'/delivery';const otherId=(await get(admin,'/users')).data.find(x=>x.username==='other').id;await send(admin,'/users/'+otherId,{active:true},'PATCH');other=await login('other');assert.equal((await send(other,path,{})).status,404);assert.equal((await send(auditor,path,{})).status,403);assert.equal((await send(agent,path,{})).data.status,'DELIVERED');assert.equal((await get(agent,'/leads/'+l.id+'/communications')).data[0].status,'DELIVERED')});

test('31. daily targets scoped, distinct connections, saved drafts and status tags',async()=>{const a=(await get(admin,'/users')).data.find(x=>x.username==='agent'),initial=(await get(agent,'/workday')).data.agents[0];assert.equal(initial.target,30);assert.equal((await send(agent,'/daily-target',{agent_id:a.id,target:35})).status,403);assert.equal((await send(admin,'/daily-target',{agent_id:a.id,target:35})).status,200);const l=await send(agent,'/leads',{business:'New daily test',phone:'9876543391',eligible:true});assert.equal(l.status,201);assert.equal((await get(agent,'/workday/lookup?phone=9876543391')).data.lead.id,l.data.id);assert.equal((await get(other,'/workday/lookup?phone=9876543391')).status,409);const start=await send(agent,'/calls',{lead_id:l.data.id,mode:'MANUAL',record_consent:true});assert.equal(start.status,201);const id=start.data.id;const b={outcome:'CONNECTED',classification:'FROZEN',customer_voice:'Requested a later date',associate_voice:'Agreed to follow up',remarks:'Deferred project',tags:'Website',duration:120,customer_details:{contact:'Client',city:'Delhi',budget:'15000'}};assert.equal((await send(agent,`/calls/${id}/notes`,b)).status,200);const draft=(await get(agent,`/calls/${id}`)).data;assert.equal(draft.classification,'FROZEN');assert.equal(draft.lead.city,'Delhi');assert.equal(draft.customer_voice,b.customer_voice);assert.equal((await send(agent,`/calls/${id}/disposition`,b)).status,200);const saved=(await get(agent,`/leads/${l.data.id}`)).data;assert.equal(saved.status,'FROZEN');assert.ok(JSON.parse(saved.tags).includes('FROZEN'));const d=(await get(agent,'/workday')).data;assert.equal(d.agents.length,1);assert.equal(d.agents[0].target,35);assert.equal(d.agents[0].connected,initial.connected+1);assert.ok(d.agents[0].classifications.FROZEN>=1);assert.ok(d.recent.some(c=>c.id===id));globalThis.mobileRecordingCall=id});
test('32. mobile recording chunks persist and are private',async()=>{const id=globalThis.mobileRecordingCall,part=Buffer.from('audio-fixture'),payload={upload_id:'a'.repeat(32),total:part.length*2,offset:0,type:'audio/mp4',name:'phone.m4a',data:part.toString('base64')};assert.equal((await send(other,`/calls/${id}/recording-chunk`,payload)).status,404);const first=await send(agent,`/calls/${id}/recording-chunk`,payload);assert.equal(first.status,200);assert.equal(first.data.complete,false);assert.equal((await send(agent,`/calls/${id}/recording-chunk`,{...payload,offset:part.length-1})).status,409);const end=await send(agent,`/calls/${id}/recording-chunk`,{...payload,offset:part.length});assert.equal(end.status,200);assert.equal(end.data.complete,true);const r=await fetch(base+`/api/calls/${id}/recording`,{headers:{Cookie:auditor,Range:'bytes=0-3'}});assert.equal(r.status,206);assert.equal(await r.text(),'audi');assert.equal((await send(agent,`/calls/${id}/recording-chunk`,payload)).status,409)});
test('33. prior weekday activity alerts deduplicate across repeated job runs',async()=>{const day=new Date(Date.now()+19800000-86400000).toISOString().slice(0,10);await send(admin,'/email/run',{});const n=(await get(agent,'/notifications')).data.filter(x=>x.message.includes(day)&&x.message.includes('connected customers documented'));await send(admin,'/email/run',{});const n2=(await get(agent,'/notifications')).data.filter(x=>x.message.includes(day)&&x.message.includes('connected customers documented'));assert.equal(n2.length,n.length);if(![0,6].includes(new Date(day+'T12:00:00Z').getUTCDay()))assert.equal(n.length,1)});

test('34. successful sign-ins queue distinct immediate security emails, missing email is visible, history is scoped',async()=>{const before=(await get(admin,'/email/outbox')).data.filter(x=>x.kind==='LOGIN_SECURITY').length;const wrong=await send(null,'/login',{username:'invitee',password:'wrong-password'});assert.equal(wrong.status,401);assert.equal((await get(admin,'/email/outbox')).data.filter(x=>x.kind==='LOGIN_SECURITY').length,before);const headers={'User-Agent':'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36','x-vercel-ip-city':'untrusted-local'};for(let i=0;i<2;i++){const r=await request('/login',{method:'POST',body:{username:'invitee',password:'New-fixture-password-456'},headers});assert.equal(r.status,200);assert.equal(r.data.login_alert,'accepted');const own=(await get(r.cookie,'/login-activity')).data;assert.ok(own.length>=1);assert.ok(own.every(x=>x.username==='invitee'));assert.equal(own[0].location,'Unavailable');assert.equal(own[0].os,'Windows')}const after=(await get(admin,'/email/outbox')).data.filter(x=>x.kind==='LOGIN_SECURITY');assert.equal(after.length,before+2);assert.ok(after.filter(x=>x.recipient==='customer@example.test').length>=2);const history=(await get(admin,'/login-activity')).data;assert.ok(history.some(x=>x.username==='admin'));assert.ok(history.some(x=>x.username==='invitee'));assert.equal((await send(null,'/login',{username:'admin',password:pwd})).data.login_alert,'email_missing');assert.equal((await get(null,'/login-activity')).status,401)});
test('35. splash screen and original branding assets are served',async()=>{const html=await (await fetch(base+'/')).text();assert.match(html,/id="brand-loading"/);assert.match(html,/brand-seal\.webp/);assert.ok(html.includes('app.js?v='+version),'asset token must match the package version');const r=await fetch(base+'/brand-seal.webp');assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'image/webp');assert.ok((await r.arrayBuffer()).byteLength>10000);assert.equal((await fetch(base+'/brand-mark.webp')).status,200)});

test('36. one-step sales desk opens a contact and call atomically, blocks duplicate and unauthorized calls, saves classification and synchronizes manager totals',async()=>{
 const b={phone:'9876543481',contact_allowed:true,record_consent:false,source:'Referral'};
 assert.equal((await send(agent,'/workday/start',{...b,contact_allowed:false})).status,400);
 assert.equal((await send(auditor,'/workday/start',b)).status,403);
 const before=(await get(admin,'/workday')).data;
 const started=await send(agent,'/workday/start',b);assert.equal(started.status,201);const {id,lead_id}=started.data;
 assert.equal((await send(agent,'/workday/start',{...b,phone:'9876543482'})).status,409);
 assert.equal((await get(agent,'/workday/lookup?phone=9876543482')).data.lead,null);
 assert.ok((await get(admin,'/workday')).data.active.some(c=>c.id===id));
 assert.ok(!(await get(other,'/workday')).data.active.some(c=>c.id===id));
 assert.equal((await send(other,'/workday/start',b)).status,409);
 assert.equal((await send(agent,`/calls/${id}/notes`,{outcome:'',customer_voice:'Draft before outcome',tags:'Website',duration:0})).status,200);
 const draft=(await get(agent,`/calls/${id}`)).data;assert.equal(draft.outcome,null);assert.equal(draft.customer_voice,'Draft before outcome');
 const result={outcome:'CONNECTED',classification:'FROZEN',customer_voice:'Please contact later',associate_voice:'Noted the request',remarks:'Deferred',tags:'Website',duration:60,customer_details:{business:'Desk customer',contact:'Test contact',city:'Delhi'}};
 assert.equal((await send(agent,`/calls/${id}/disposition`,result)).status,200);
 const after=(await get(admin,'/workday')).data;assert.equal(after.stages.FROZEN,(before.stages.FROZEN||0)+1);assert.ok(after.recent.some(c=>c.id===id&&c.classification==='FROZEN'));assert.ok(!after.active.some(c=>c.id===id));
 const saved=(await get(agent,`/leads/${lead_id}`)).data;assert.equal(saved.business,'Desk customer');assert.ok(JSON.parse(saved.tags).includes('FROZEN'));
 assert.equal((await send(agent,'/workday/start',b)).status,409);
 assert.equal((await get(agent,'/leads?status=FROZEN')).data.rows.find(l=>l.id===lead_id).id,lead_id);
});

test('37. PWA manifest and service worker use official icons and no CRM cache',async()=>{const r=await fetch(base+'/manifest.webmanifest');assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/application\/manifest/);const m=await r.json();assert.equal(m.display,'standalone');assert.equal(m.scope,'/');for(const icon of m.icons){const x=await fetch(base+icon.src);assert.equal(x.status,200);assert.equal(x.headers.get('content-type'),'image/png')}const js=await (await fetch(base+'/sw.js')).text();assert.match(js,/notificationclick/);assert.doesNotMatch(js,/caches\.put|caches\.open|localStorage/);assert.match(await(await fetch(base+'/install.js')).text(),/beforeinstallprompt/)});
test('38. command centre scoped counts and approved client receipts with duplicate and overpayment protection',async()=>{assert.equal((await get(agent,'/command-centre')).status,403);const cmd=await get(admin,'/command-centre');assert.equal(cmd.status,200);assert.ok(Number.isInteger(cmd.data.pending_audits));const rows=(await get(agent,'/revenue')).data;assert.ok(rows.length);const row=rows.find(r=>r.amount_paise===1500000);assert.ok(row);assert.equal((await get(other,'/revenue/'+row.id)).status,404);const payment={amount_paise:500000,reference:'receipt-001'};assert.equal((await send(agent,'/revenue/'+row.id+'/payment',payment)).status,403);assert.equal((await send(admin,'/revenue/'+row.id+'/payment',payment)).status,201);assert.equal((await send(admin,'/revenue/'+row.id+'/payment',payment)).status,409);assert.equal((await send(admin,'/revenue/'+row.id+'/payment',{amount_paise:1500001,reference:'too high'})).status,409);assert.equal((await send(admin,'/revenue/'+row.id+'/handover',{status:'READY',recipient:'Development team',requirements:'Confirmed scope'})).status,200);const detail=(await get(agent,'/revenue/'+row.id)).data;assert.equal(detail.payments.length,1);assert.equal(detail.payments[0].amount_paise,500000);assert.equal(detail.handover.status,'READY');assert.equal((await get(agent,'/revenue')).data.find(r=>r.id===row.id).received,500000)});
test('39. supervisor audit assignment, team isolation and provider jobs disabled by default',async()=>{const users=(await get(admin,'/users')).data,reviewer=users.find(u=>u.username==='auditor');const rows=(await get(admin,'/audit-assignments')).data;const row=rows.find(r=>r.agent==='agent');assert.ok(row);assert.equal((await send(agent,'/audit-assignments',{call_id:row.id,auditor_id:reviewer.id})).status,403);assert.equal((await send(admin,'/audit-assignments',{call_id:row.id,auditor_id:reviewer.id})).status,200);assert.equal((await get(auditor,'/audit-assignments')).data.find(r=>r.id===row.id).auditor_id,reviewer.id);assert.equal((await get(other,'/audit-assignments')).status,403);assert.equal((await send(agent,'/provider/run',{})).status,403);assert.deepEqual((await send(admin,'/provider/run',{})).data,{enabled:false,processed:0});assert.equal((await get(agent,'/realtime/channel')).data.enabled,false);assert.equal((await get(agent,'/push/config')).data.enabled,false);assert.equal((await get(null,'/jobs/provider')).status,401);assert.equal((await get(null,'/jobs/push')).status,401)});

test('40. custom tag catalogue and approved workday exceptions stay server-scoped',async()=>{assert.equal((await send(agent,'/tag-catalog',{name:'Partner referral',active:true})).status,403);assert.equal((await send(admin,'/tag-catalog',{name:'Partner referral',active:true})).status,200);assert.ok((await get(agent,'/tag-catalog')).data.some(x=>x.name==='Partner referral'));assert.equal((await send(admin,'/tag-catalog',{name:'Partner referral',active:false})).status,200);assert.ok(!(await get(agent,'/tag-catalog')).data.some(x=>x.name==='Partner referral'));const day=new Date(Date.now()+19800000).toISOString().slice(0,10);assert.equal((await send(agent,'/workday-exceptions',{agent_id:globalThis.agentId,day,reason:'Test'})).status,403);assert.equal((await send(admin,'/workday-exceptions',{agent_id:globalThis.agentId,day,reason:'Approved absence'})).status,200);assert.equal((await get(agent,'/workday')).data.agents[0].excused,true);assert.equal((await get(other,'/workday-exceptions?day='+day)).data.length,0);assert.equal((await send(admin,'/workday-exceptions',{agent_id:globalThis.agentId,day,clear:true})).status,200);assert.equal((await get(agent,'/workday')).data.agents[0].excused,false)});
test('41. AI review requires authorization and configured provider, with cross-team access protection',async()=>{assert.equal((await get(other,'/insights/'+callId)).status,404);assert.equal((await get(agent,'/insights/'+callId)).data.enabled,false);assert.equal((await send(agent,'/insights/'+callId,{authorized:false})).status,400);assert.equal((await send(agent,'/insights/'+callId,{authorized:true})).status,503)});

test('42. productivity presence is session-scoped; availability shared across devices; logout preserves history',async()=>{
 const south=(await get(admin,'/teams')).data.find(t=>t.name==='Team South').id;
 const north=(await get(admin,'/teams')).data.find(t=>t.name==='Team North').id;
 const a=await send(admin,'/users',{name:'Productivity North',username:'prod_north',role:'ASSOCIATE',team_id:north,password:pwd});
 const b=await send(admin,'/users',{name:'Productivity South',username:'prod_south',role:'ASSOCIATE',team_id:south,password:pwd});assert.equal(a.status,201);assert.equal(b.status,201);
 const first=await login('prod_north'),second=await login('prod_north'),southCookie=await login('prod_south'),tl=await login('tl_north');globalThis.prodTest={id:a.data.id,otherId:b.data.id,first,second,southCookie,tl};
 assert.equal((await send(first,'/productivity/heartbeat',{})).data.online_devices,2);assert.equal((await send(second,'/productivity/availability',{status:'ON_BREAK'})).status,200);assert.equal((await send(first,'/productivity/heartbeat',{})).data.availability,'ON_BREAK');
 assert.equal((await send(first,'/productivity/availability',{status:'FAKE'})).status,400);assert.equal((await send(tl,'/productivity/availability',{status:'AVAILABLE'})).status,403);
 assert.equal((await get(tl,'/productivity/detail?agent_id='+b.data.id)).status,404);assert.equal((await get(southCookie,'/productivity/detail?agent_id='+a.data.id)).status,404);assert.equal((await get(auditor,'/productivity')).status,403);
 assert.equal((await send(second,'/logout',{})).status,200);assert.equal((await send(second,'/productivity/heartbeat',{})).status,401);assert.equal((await send(first,'/productivity/heartbeat',{})).data.online_devices,1);
 const d=(await get(first,'/productivity/detail')).data;assert.equal(d.sessions.length,2);assert.ok(d.sessions.some(r=>r.state==='SIGNED_OUT'&&r.ended_at));assert.ok(d.timeline.some(r=>r.action==='LOGOUT_SUCCESS'));assert.ok(d.timeline.some(r=>r.action==='AVAILABILITY_CHANGED'));assert.ok(!JSON.stringify(d).includes('session_hash'));
});
test('43. end-of-day submission is server calculated, blocks open call, preserves distinct totals and historical target',async()=>{
 const {id,first,tl}=globalThis.prodTest;const day=new Date(Date.now()+19800000).toISOString().slice(0,10);
 assert.equal((await send(tl,'/daily-target',{agent_id:id,target:2})).status,200);const l=await send(first,'/leads',{business:'Productivity customer',phone:'9876500999',eligible:true});assert.equal(l.status,201);
 for(let i=0;i<2;i++){const c=await send(first,'/calls',{lead_id:l.data.id});assert.equal(c.status,201);assert.equal((await send(first,'/productivity/submit',{notes:'Open call'})).status,409);assert.equal((await send(first,'/calls/'+c.data.id+'/disposition',{outcome:'CONNECTED',classification:'WARM',customer_voice:'Interested',associate_voice:'Discussed services',duration:45})).status,200)}
 const result=await send(first,'/productivity/submit',{notes:'Two conversations, one customer',connected:999});assert.equal(result.status,200);const report=(await get(first,'/productivity')).data.agents[0];assert.equal(report.connected,1);assert.equal(report.attempts,2);assert.equal(report.target,2);assert.equal(report.submission.connected,1);assert.equal(report.changed_since_submission,false);
 const detail=(await get(tl,'/productivity/detail?agent_id='+id)).data;assert.equal(detail.hours.reduce((n,h)=>n+h.attempts,0),2);assert.equal(detail.notes,'Two conversations, one customer');assert.equal(detail.timeline.filter(x=>x.action==='DAILY_SUBMITTED').length,1);
 const cal=await get(first,'/productivity/calendar?month='+day.slice(0,7));assert.equal(cal.status,200);assert.equal(cal.data.days.find(r=>r.day===day).target,2);assert.equal((await get(first,'/productivity?day=2026-02-30')).status,400);assert.equal((await get(first,'/productivity/calendar?month=2099-01')).status,400);
 const c=await send(first,'/calls',{lead_id:l.data.id});assert.equal(c.status,201);assert.equal((await send(first,'/calls/'+c.data.id+'/disposition',{outcome:'NO_ANSWER',remarks:'No answer'})).status,200);assert.equal((await get(first,'/productivity')).data.agents[0].changed_since_submission,true);
});
test('44. manager-approved incentive is scoped, unique and not a payout; notification counter matches server',async()=>{
 const {id,first,tl,southCookie}=globalThis.prodTest,day=new Date(Date.now()+19800000).toISOString().slice(0,10);const b={agent_id:id,day,amount_paise:25000,reason:'Supervisor recognition'};
 assert.equal((await send(first,'/productivity/incentives',b)).status,403);assert.equal((await send(tl,'/productivity/incentives',b)).status,403);assert.equal((await send(admin,'/productivity/incentives',b)).status,201);assert.equal((await send(admin,'/productivity/incentives',b)).status,409);assert.equal((await get(southCookie,'/productivity/incentives?agent_id='+id)).status,404);assert.equal((await get(first,'/productivity/incentives')).data[0].amount_paise,25000);
 const before=await get(first,'/notifications/count');assert.ok(Number.isInteger(before.data.unread));await send(first,'/notifications/read',{});assert.equal((await get(first,'/notifications/count')).data.unread,0);
});


test('45. direct customer entry saves notes, tags and authorized audio without placing a call',async()=>{
 const b={business:'Direct entry QA',phone:'9876543491',remarks:'Requested a website proposal',classification:'WARM',tags:'Website, Demo',conversation:true,record_consent:true};
 assert.equal((await send(auditor,'/customer-entries',b)).status,403);
 assert.equal((await send(agent,'/customer-entries',{...b,conversation:false})).status,400);
 const r=await send(agent,'/customer-entries',b);assert.equal(r.status,201);assert.ok(r.data.call_id);
 const l=await get(agent,'/leads/'+r.data.lead_id);assert.equal(l.data.status,'WARM');assert.ok(JSON.parse(l.data.tags).includes('Website'));
 assert.equal((await get(other,'/leads/'+r.data.lead_id)).status,404);
 const audio=await send(agent,'/calls/'+r.data.call_id+'/recording-chunk',{upload_id:'b'.repeat(32),total:4,offset:0,type:'audio/wav',name:'test.wav',data:Buffer.from('test').toString('base64')});
 assert.equal(audio.status,200);assert.equal(audio.data.complete,true);
 const note=await send(agent,'/customer-entries',{business:'Research only',phone:'9876543492',remarks:'Research notes',conversation:false});
 assert.equal(note.status,201);assert.equal(note.data.call_id,null);
 assert.ok((await get(agent,'/leads/'+note.data.lead_id)).data.events.some(e=>e.action==='CUSTOMER_ENTRY_SAVED'));
 assert.equal((await send(other,'/customer-entries',b)).status,409);
});

test('management client reviews are private, version-bound and preserve history',async()=>{
 const entry=await send(agent,'/customer-entries',{business:'Review fixture',phone:'9876543493',remarks:'Initial private notes'});
 assert.equal(entry.status,201);const id=entry.data.lead_id;
 assert.equal((await get(agent,'/client-reviews')).status,403);
 assert.equal((await get(auditor,'/client-reviews/'+id)).status,403);
 assert.equal((await send(agent,'/client-reviews/'+id,{decision:'VERIFIED',reason:'No'})).status,403);
 const initial=(await get(admin,'/client-reviews/'+id)).data;assert.equal(initial.status,'PENDING');
 assert.equal((await send(admin,'/client-reviews/'+id,{revision:initial.revision,decision:'VERIFIED',reason:'Checked source'})).status,200);
 assert.equal((await get(agent,'/leads/'+id)).data.client_review.status,'VERIFIED');
 assert.equal((await send(agent,'/customer-entries',{business:'Review fixture',phone:'9876543493',remarks:'Updated private notes'})).status,201);
 assert.equal((await get(admin,'/client-reviews/'+id)).data.status,'PENDING');
 assert.equal((await send(admin,'/client-reviews/'+id,{revision:initial.revision,decision:'VERIFIED',reason:'Stale'})).status,409);
 const fresh=(await get(admin,'/client-reviews/'+id)).data;
 assert.equal((await send(admin,'/client-reviews/'+id,{revision:fresh.revision,decision:'CHANGES_REQUESTED',reason:'Check source'})).status,200);
 const events=(await get(agent,'/leads/'+id)).data.events;assert.equal(events.filter(e=>e.action==='CLIENT_DATA_REVIEWED').length,2);
});

test('isolated test workspace handles 30 mixed customer classifications',async()=>{
 const categories=['HOT','WARM','COLD','FROZEN','NEW'];
 // +999 is deliberately unassigned. These fixtures never leave the test database.
 const rows=Array.from({length:30},(_,i)=>({
  business:'Isolated fixture '+String(i+1).padStart(2,'0'),
  phone:'+999000000'+String(i+1).padStart(3,'0'),
  tags:'ISOLATED_FIXTURE, Website',eligible:true
 }));
 const imported=await send(agent,'/leads/import',{rows});
 assert.equal(imported.status,200);
 assert.equal(imported.data.added,30);
 const leads=(await get(agent,'/leads?tag=ISOLATED_FIXTURE&limit=100')).data.rows;
 assert.equal(leads.length,30);
 for(const [i,lead] of leads.entries()){
  const classification=categories[Math.floor(i/6)];
  if(classification==='NEW')continue;
  const call=await send(agent,'/calls',{lead_id:lead.id});
  assert.equal(call.status,201);
  const result=await send(agent,'/calls/'+call.data.id+'/disposition',{
   outcome:'CONNECTED',classification,customer_voice:'Synthetic test conversation',
   associate_voice:'Synthetic test response',tags:'ISOLATED_FIXTURE, Website'
  });
  assert.equal(result.status,200);
 }
 const final=(await get(agent,'/leads?tag=ISOLATED_FIXTURE&limit=100')).data.rows;
 for(const category of categories)assert.equal(final.filter(l=>l.status===category).length,6);
});

test('customer tagging: employee, manager and admin persist changes with scoped history',async()=>{
 const teams=(await get(admin,'/teams')).data;
 const north=teams.find(t=>t.name==='Team North').id;
 const south=teams.find(t=>t.name==='Team South').id;
 const manager=await login('manager');
 const tl=await login('tl_north');
 const own=await send(agent,'/leads',{business:'Tag workflow test',phone:'9876543251',eligible:true});
 assert.equal(own.status,201);
 const id=own.data.id, path='/leads/'+id+'/classification';
 const foreign=await send(admin,'/leads',{business:'Tag foreign test',phone:'9876543252',team_id:south});
 assert.equal(foreign.status,201);
 assert.equal((await send(agent,path,{classification:'WARM',tags:'Website, Retail'})).status,200);
 let record=(await get(agent,'/leads/'+id)).data;
 assert.equal(record.status,'WARM');assert.deepEqual(JSON.parse(record.tags),['Website','Retail']);
 assert.equal((await send(manager,path,{classification:'HOT',tags:'CRM'})).status,200);
 assert.equal((await send(tl,path,{tags:'CRM, Demo'})).status,200);
 assert.equal((await send(admin,path,{classification:'FROZEN',tags:'CRM, Demo'})).status,200);
 record=(await get(manager,'/leads/'+id)).data;
 assert.equal(record.status,'FROZEN');
 assert.ok(record.events.some(e=>e.action==='LEAD_UPDATED'&&e.actor==='BI Administrator'));
 assert.equal((await send(auditor,path,{tags:'Forbidden'})).status,403);
 assert.equal((await send(manager,'/leads/'+foreign.data.id+'/classification',{tags:'Forbidden'})).status,404);
 assert.equal((await send(agent,'/leads/'+foreign.data.id+'/classification',{tags:'Forbidden'})).status,404);
 assert.equal((await send(admin,path,{classification:'SALE'})).status,400);
 assert.equal((await send(admin,path,{classification:'UNKNOWN'})).status,400);
 assert.equal((await send(admin,'/leads/'+id,{dnc:true},'PATCH')).status,200);
 assert.equal((await send(agent,path,{tags:'Blocked'})).status,409);
 assert.equal((await send(manager,path,{classification:'HOT'})).status,409);
});

test('sale tagging requires evidence and management approval',async()=>{
 const r=await send(agent,'/leads',{business:'Sale tag test',phone:'9876543253',eligible:true});
 assert.equal(r.status,201);
 const id=r.data.id,path='/leads/'+id+'/classification';
 assert.equal((await send(agent,path,{classification:'SALE_PENDING'})).status,400);
 assert.equal((await send(agent,path,{classification:'SALE_PENDING',reason:'Customer agreed to proposal; review reference P-123'})).status,200);
 const lead=(await get(agent,'/leads/'+id)).data;
 assert.equal(lead.status,'SALE_PENDING');
 assert.ok(lead.events.some(e=>e.action==='LEAD_UPDATED'&&e.detail.includes('P-123')));
 const payload={lead_id:id,amount_paise:1500000,rate_bps:1000,reference:'P-123'};
 assert.equal((await send(agent,'/sales',payload)).status,403);
 assert.equal((await send(await login('manager'),'/sales',payload)).status,201);
 assert.equal((await get(agent,'/leads/'+id)).data.status,'SALE');
});

test('commission reconciliation exposes collection gaps without changing payout policy',async()=>{
 const ledger=(await get(agent,'/commissions')).data;
 const row=ledger.find(r=>r.lead_id===globalThis.verifiedLead);
 assert.ok(row);
 assert.equal(row.received_paise,500000);
 assert.equal(row.outstanding_paise,1000000);
 assert.equal(row.paid_paise,180000);
 assert.equal(row.collection_review,true);
 assert.equal((await get(await login('manager'),'/commissions')).data.find(r=>r.id===row.id).collection_review,true);
 const receipt=await send(admin,'/revenue/'+row.id+'/payment',{amount_paise:1000000,reference:'reconciliation-final-receipt'});
 assert.equal(receipt.status,201);
 const settled=(await get(agent,'/commissions')).data.find(r=>r.id===row.id);
 assert.equal(settled.received_paise,1500000);
 assert.equal(settled.outstanding_paise,0);
 assert.equal(settled.collection_review,false);
 assert.equal(settled.paid_paise,180000);
 const csv=await fetch(base+'/api/commissions?format=csv',{headers:{Cookie:agent}});
 assert.match(await csv.text(),/received_paise,outstanding_paise,collection_review/);
});

test('contact sheet preview, scoped assignment, duplicate protection and batch filtering',async()=>{
 const teams=(await get(admin,'/teams')).data,north=teams.find(t=>t.name==='Team North').id;
 const users=(await get(admin,'/users')).data,owner=users.find(u=>u.username==='agent').id,foreign=users.find(u=>u.username==='other').id;
 const manager=await login('manager');
 const file=Buffer.from('Company Name,Mobile,Notes,Tags\nSample Alpha,9876543261,Website needed,Warm\nSample Beta,9876543262,Call next week,Cold').toString('base64');
 const preview=await send(manager,'/contacts/import-preview',{name:'team.csv',base64:file});
 assert.equal(preview.status,200);assert.equal(preview.data.mapping.business,0);assert.equal(preview.data.rows.length,2);
 assert.equal((await send(auditor,'/contacts/import-preview',{name:'team.csv',base64:file})).status,403);
 const rows=[{business:'Sample Alpha',phone:'9876543261',tags:'Warm'},{business:'Sample Beta',phone:'9876543262',tags:'Cold'},{business:'Duplicate',phone:'9876543261'}];
 assert.equal((await send(manager,'/contacts/import',{rows,owner_ids:[foreign]})).status,403);
 assert.equal((await send(admin,'/contacts/import',{rows})).status,400);
 const result=await send(manager,'/contacts/import',{rows,owner_ids:[owner],eligible:false,sheet_name:'team.csv'});
 assert.equal(result.status,200);assert.equal(result.data.added,2);assert.equal(result.data.assigned,2);assert.equal(result.data.errors.length,1);
 const filtered=await get(agent,'/leads?tag='+encodeURIComponent(result.data.batch_tag));assert.equal(filtered.data.total,2);
 assert.equal((await get(other,'/leads?tag='+encodeURIComponent(result.data.batch_tag))).data.total,0);
 assert.ok(filtered.data.rows.every(x=>x.team_id===north));
});

test('quality score corrections require independent manager approval and stay scoped',async()=>{
 const agentRow=(await get(admin,'/users')).data.find(u=>u.username==='agent');
 const day=new Date(Date.now()+19800000).toISOString().slice(0,10);
 const path='/productivity/score?agent_id='+agentRow.id+'&day='+day;
 const initial=await get(agent,path);assert.equal(initial.status,200);assert.ok(initial.data.connected>=0);
 assert.equal((await get(other,path)).status,404);
 assert.equal((await send(agent,'/productivity/score-review',{agent_id:agentRow.id,day,quality:80,reason:'Evidence'})).status,403);
 assert.equal((await send(auditor,'/productivity/score-review',{agent_id:agentRow.id,day,quality:80,reason:'Reviewed evidence'})).status,201);
 assert.equal((await send(auditor,'/productivity/score-review',{agent_id:agentRow.id,day,quality:80,reason:'Duplicate'})).status,409);
 const pending=(await get(admin,path)).data.reviews.find(r=>r.status==='PENDING');
 assert.ok(pending);assert.equal((await get(agent,path)).data.reviews.some(r=>r.status==='PENDING'),false);
 assert.equal((await send(auditor,'/productivity/score-review/'+pending.id,{decision:'APPROVE',note:'Self approval'})).status,403);
 assert.equal((await send(admin,'/productivity/score-review/'+pending.id,{decision:'APPROVE',note:'Evidence checked'})).status,200);
 assert.equal((await get(agent,path)).data.quality,80);
});
test('profile nickname cannot change identity or expose infrastructure to employees',async()=>{
 const before=(await get(agent,'/me')).data;
 assert.equal(before.database,undefined);assert.equal(before.brevo,undefined);
 assert.equal((await send(agent,'/profile-preferences',{preferred_name:'Sales nickname'})).status,200);
 assert.equal((await get(agent,'/profile-preferences')).data.preferred_name,'Sales nickname');
 assert.equal((await get(agent,'/me')).data.name,before.name);
});

test('scheduled follow-ups are immediately visible within scope and reschedule correctly',async()=>{
 const r=await send(agent,'/leads',{business:'Scheduled follow-up test',phone:'9876543288'});
 assert.equal(r.status,201);
 const due='2099-02-01T10:30:00.000Z';
 assert.equal((await send(agent,'/leads/'+r.data.id,{follow_up:due},'PATCH')).status,200);
 const mine=(await get(agent,'/follow-ups')).data;
 assert.ok(mine.some(l=>l.lead_id===r.data.id&&l.due_at===due));
 assert.ok(!(await get(other,'/follow-ups')).data.some(l=>l.lead_id===r.data.id));
 assert.ok((await get(admin,'/follow-ups')).data.some(l=>l.lead_id===r.data.id));
 assert.equal((await send(agent,'/leads/'+r.data.id,{follow_up:null},'PATCH')).status,200);
 assert.ok(!(await get(agent,'/follow-ups')).data.some(l=>l.lead_id===r.data.id));
});

test('manager onboarding fixes reporting manager and validates team leader',async()=>{
 const teams=(await get(admin,'/teams')).data,team=teams.find(t=>t.name==='Team North'),otherTeam=teams.find(t=>t.name==='Team South');
 const create=(name,role,team_id)=>send(admin,'/users',{name,username:name,role,team_id,password:pwd});
 const manager=await create('northmanager','MANAGER',team.id),tl=await create('northleader','TL',team.id),foreign=await create('southleader','TL',otherTeam.id);
 assert.equal(manager.status,201);assert.equal(tl.status,201);assert.equal(foreign.status,201);
 const cookie=await login('northmanager');
 const employee={name:'New Associate',username:'newassociate',role:'ASSOCIATE',team_id:team.id,tl_id:tl.data.id,password:pwd};
 assert.equal((await send(cookie,'/users',{...employee,role:'ADMIN'})).status,403);
 assert.equal((await send(cookie,'/users',{...employee,team_id:otherTeam.id})).status,403);
 assert.equal((await send(cookie,'/users',{...employee,manager_id:99999})).status,403);
 assert.equal((await send(cookie,'/users',{...employee,tl_id:foreign.data.id})).status,400);
 const created=await send(cookie,'/users',employee);assert.equal(created.status,201);
 const lines=(await get(admin,'/reporting-assignments')).data;
 assert.equal(lines.find(x=>x.employee_id===created.data.id).manager_id,manager.data.id);
 assert.equal(lines.find(x=>x.employee_id===created.data.id).tl_id,tl.data.id);
 assert.equal((await send(cookie,'/admin/reporting-assignments/'+created.data.id,{manager_id:manager.data.id,tl_id:tl.data.id})).status,403);
 assert.ok((await get(cookie,'/admin/onboarding')).data.every(x=>x.id!==foreign.data.id));
 const emp=await login('newassociate');
 const entry=await send(emp,'/customer-entries',{phone:'9876543999',business:'Follow-up test',remarks:'Requested a meeting',classification:'WARM',follow_up:'2027-02-01T10:00:00+05:30'});
 assert.equal(entry.status,201);
 const follow=(await get(emp,'/follow-ups')).data.find(x=>x.lead_id===entry.data.lead_id);
 assert.equal(follow.owner_id,created.data.id);assert.equal(follow.due_at,'2027-02-01T04:30:00.000Z');
 const inbox=(await get(cookie,'/lead-handoffs')).data;
 assert.ok(inbox.some(x=>x.lead_id===entry.data.lead_id&&x.target_id===manager.data.id));
});
