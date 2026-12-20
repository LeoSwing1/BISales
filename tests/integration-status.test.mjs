import {test} from 'node:test';
import assert from 'node:assert/strict';
import {integrationConfiguration,integrationStatus} from '../integration-status.mjs';
import {productivityCSV} from '../productivity.mjs';
test('diagnostics use names only and distinguish configured, missing, invalid and disabled integrations',()=>{
 const env={VERCEL:'1',BI_DATABASE_MODE:'postgres',DATABASE_URL:'postgresql://user:secret-one@db.example.test/db',BREVO_API_KEY:'secret-two',BREVO_SENDER_EMAIL:'sender@example.test',CRON_SECRET:'tiny-value',BI_REALTIME_URL:'https://abc.supabase.co',EXOTEL_ENABLED:'true',OPENAI_API_KEY:'secret-three',TRANSCRIPTION_ENABLED:'true',TRANSCRIPTION_SPLIT_STEREO:'true'};
 const r=integrationConfiguration(env),get=id=>r.find(x=>x.id===id);
 assert.equal(get('database').state,'CONFIGURED');assert.equal(get('email').state,'CONFIGURED');assert.equal(get('cron').state,'INVALID');assert.equal(get('realtime').state,'MISSING');assert.deepEqual(get('realtime').missing,['BI_REALTIME_ANON_KEY']);assert.equal(get('push').state,'OPTIONAL');assert.equal(get('exotel').state,'MISSING');assert.equal(get('transcription').state,'INVALID');assert.equal(get('insights').state,'DISABLED');
 for(const value of ['secret-one','secret-two','secret-three','sender@example.test','db.example.test','tiny-value'])assert.ok(!JSON.stringify(r).includes(value));
 assert.equal(integrationConfiguration({BI_DATABASE_MODE:'sqlite'})[0].state,'LOCAL_TEST');assert.equal(integrationConfiguration({BI_DATABASE_MODE:'sqlite',VERCEL:'1'})[0].state,'MISSING');
});
test('runtime diagnostics only expose recognised counts and never make a provider call',async()=>{
 const env={BI_DATABASE_MODE:'postgres',DATABASE_URL:'postgresql://user:password@db.example.test/db',BI_REALTIME_URL:'https://abc.supabase.co',BI_REALTIME_ANON_KEY:'e30.'+Buffer.from(JSON.stringify({ref:'abc',role:'anon'})).toString('base64url')+'.sig'};
 const one=async sql=>sql.includes('to_regclass')?{installed:0}:sql.includes('min(created_at)')?{oldest:'2026-12-20T04:00:00.000Z'}:{n:2,ok:1};
 const q=async sql=>sql.includes('email_outbox')?[{status:'QUEUED',n:'3'},{status:'CUSTOM_SECRET',n:100}]:[{status:'FAILED',n:1}];
 const r=await integrationStatus({q,one,databaseMode:'postgres',env,clock:()=> '2026-12-20T05:00:00.000Z'});
 assert.equal(r.checks.find(x=>x.id==='database').state,'CONNECTED');assert.equal(r.checks.find(x=>x.id==='realtime').state,'SETUP_REQUIRED');assert.equal(r.queues.email.QUEUED,3);assert.equal(r.queues.email.DELIVERED,0);assert.equal(r.queues.transcripts.FAILED,1);assert.equal(r.queues.active_users_without_email,2);assert.ok(!JSON.stringify(r).includes('CUSTOM_SECRET'));assert.ok(!JSON.stringify(r).includes('password'));
});
test('productivity CSV prevents spreadsheet formula injection and excludes private notes',()=>{
 const csv=productivityCSV([{id:1,name:'=HYPERLINK("test")',day:'2026-12-20',target:null,connected:1,attempts:2,notes:'PRIVATE NOTES',online_devices:2,submission:{attempts:1,connected:1}}]);
 assert.match(csv,/"'=HYPERLINK\(""test""\)"/);assert.ok(!csv.includes('PRIVATE NOTES'));assert.ok(!csv.includes('online_devices'));assert.match(csv,/2026-12-20/);
});
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
test('integration panel renders actual counts and escapes readiness text',()=>{
 const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const data={as_of:'2026-12-20T04:00:00.000Z',queues:{email:{QUEUED:4,FAILED:1,UNCERTAIN:2,BOUNCED:0,BLOCKED:0,DELIVERED:3},active_users_without_email:2,provider_pending:1,transcripts:{QUEUED:2,RUNNING:1},push_subscriptions:0},checks:[{label:'Brevo',state:'MISSING',message:'<img src=x>',missing:['BREVO_API_KEY']}]};
 const empty={addEventListener(){}};
 const html=runInNewContext(src.slice(0,src.lastIndexOf('(async()=>{showLoading'))+'\nintegrationPanel(fixture)',{fixture:data,document:{querySelector:()=>empty,getElementById:()=>null,addEventListener(){}},setInterval(){},clearInterval(){},setTimeout(){},clearTimeout(){}});
 assert.match(html,/Email queued/);assert.match(html,/<strong>4<\/strong>/);assert.match(html,/BREVO_API_KEY/);assert.match(html,/&lt;img src=x&gt;/);assert.doesNotMatch(html,/<img src=x>/);
});
