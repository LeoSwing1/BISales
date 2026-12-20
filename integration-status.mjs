// Read-only diagnostics: never return environment values, recipient addresses,
// connection URLs, API tokens, provider response bodies or employee records.
import {postgresConfig} from './postgres.mjs';
import {brevoConfigured} from './brevo.mjs';
import {publicURL} from './mail.mjs';
import {realtimeConfig} from './realtime.mjs';
import {pushConfig} from './push.mjs';
const present=(env,key)=>typeof env[key]==='string'&&env[key].trim().length>0;
const entry=(id,label,state,missing=[],message='')=>({id,label,state,missing,message});
const group=(env,keys)=>keys.filter(k=>!present(env,k));
export function integrationConfiguration(env=process.env,{cloud=env.VERCEL==='1'||env.BI_SERVERLESS==='true'}={}){
 const result=[];
 const dbMissing=group(env,['BI_DATABASE_MODE','DATABASE_URL']);
 let database;
 if(env.BI_DATABASE_MODE==='sqlite'&&!cloud&&!present(env,'DATABASE_URL'))database=entry('database','Supabase database','LOCAL_TEST',[],'SQLite is for isolated local tests only.');
 else if(dbMissing.length)database=entry('database','Supabase database','MISSING',dbMissing,'PostgreSQL is required for production.');
 else if(env.BI_DATABASE_MODE!=='postgres')database=entry('database','Supabase database','INVALID',[],'BI_DATABASE_MODE must be postgres.');
 else {try{const {config}=postgresConfig(env);database=entry('database','Supabase database',config.ssl?.rejectUnauthorized===true?'CONFIGURED':'INVALID',[],config.ssl?.rejectUnauthorized===true?'Connection configuration uses verified TLS.':'Verified TLS is required for cloud databases.')}catch{database=entry('database','Supabase database','INVALID',[],'Check DATABASE_URL, encoding and the official CA configuration.')}} 
 result.push(database);
 const emailMissing=group(env,['BREVO_API_KEY','BREVO_SENDER_EMAIL']);
 let validOrigin=true;try{publicURL(env)}catch{validOrigin=false}
 result.push(entry('email','Brevo transactional email',emailMissing.length?'MISSING':!brevoConfigured(env)||!validOrigin?'INVALID':'CONFIGURED',emailMissing,!validOrigin?'BI_PUBLIC_URL must be a valid HTTPS origin.':'Configuration only; use the existing test email and inspect delivery records.'));
 const cronMissing=group(env,['CRON_SECRET']);
 result.push(entry('cron','Scheduled automation',cronMissing.length?'MISSING':env.CRON_SECRET.length<16?'INVALID':'CONFIGURED',cronMissing,'Vercel schedule execution still needs verification. Never expose the cron secret.'));
 const rtMissing=group(env,['BI_REALTIME_URL','BI_REALTIME_ANON_KEY']);
 result.push(entry('realtime','Supabase Realtime',rtMissing.length===2?'OPTIONAL':rtMissing.length?'MISSING':realtimeConfig(env)?'CONFIGURED':'INVALID',rtMissing,'Polling remains available. Private Realtime SQL and a successful browser channel join are required.'));
 const pushMissing=group(env,['BI_PUSH_PUBLIC_KEY','BI_PUSH_PRIVATE_KEY']);
 result.push(entry('push','Background Web Push',pushMissing.length===2?'OPTIONAL':pushMissing.length?'MISSING':pushConfig(env)?'CONFIGURED':'INVALID',pushMissing,'Browser permission, valid subscriptions and actual delivery are required.'));
 const toggle=(id,label,flag,keys,detail)=>{const missing=group(env,keys);return entry(id,label,env[flag]==='true'?(missing.length?'MISSING':'CONFIGURED'):'DISABLED',env[flag]==='true'?missing:[],detail)};
 const exotel=toggle('exotel','Exotel calling','EXOTEL_ENABLED',['EXOTEL_SID','EXOTEL_KEY','EXOTEL_TOKEN','EXOTEL_CALLER_ID'],'Manual call logging remains available. Enable only for an approved account.');
 if(exotel.state==='CONFIGURED'&&!['api.in.exotel.com','api.exotel.com'].includes(env.EXOTEL_HOST||'api.in.exotel.com')){exotel.state='INVALID';exotel.message='EXOTEL_HOST must be an approved Exotel host.'}
 result.push(exotel);
 const transcription=toggle('transcription','Audio transcription','TRANSCRIPTION_ENABLED',['OPENAI_API_KEY'],'Authorized recordings only; provider and language accuracy not verified.');
 if(transcription.state==='CONFIGURED'&&cloud&&env.TRANSCRIPTION_SPLIT_STEREO==='true'){transcription.state='INVALID';transcription.message='Dual-channel FFmpeg requires a persistent worker, not Vercel.'}
 result.push(transcription,toggle('insights','AI call review','AI_INSIGHTS_ENABLED',['OPENAI_API_KEY'],'Human review is required; provider usage can incur costs.'));
 return result;
}
export async function integrationStatus({q,one,databaseMode,env=process.env,clock=()=>new Date().toISOString(),pushAvailable=async()=>{try{await import('web-push');return true}catch{return false}}}){
 const checks=integrationConfiguration(env);
 const db=checks.find(c=>c.id==='database');
 await one('SELECT 1 AS ok');
 if(databaseMode==='postgres'&&db.state==='CONFIGURED'){db.state='CONNECTED';db.message='Authenticated database query succeeded with verified TLS configuration.'}
 const realtime=checks.find(c=>c.id==='realtime');
 if(realtime.state==='CONFIGURED'){
  if(databaseMode!=='postgres'){realtime.state='INVALID';realtime.message='Private Realtime requires the PostgreSQL backend.'}
  else{
   try{const row=await one("SELECT CASE WHEN to_regclass('bi_sales.realtime_channels') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_catalog.pg_trigger WHERE tgname='bi_sales_refresh' AND tgrelid=to_regclass('bi_sales.events') AND tgenabled<>'D') AND EXISTS(SELECT 1 FROM pg_catalog.pg_trigger WHERE tgname='bi_sales_notification_refresh' AND tgrelid=to_regclass('bi_sales.notifications') AND tgenabled<>'D') AND EXISTS(SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname='realtime' AND tablename='messages' AND policyname='bi_sales_receive_refresh') THEN 1 ELSE 0 END AS installed");
   if(!Number(row?.installed)){realtime.state='SETUP_REQUIRED';realtime.message='Apply scripts/realtime.sql to the same Supabase database.'}
   else{realtime.message='Private-channel schema objects found; verify a live browser join.'}
   }catch{realtime.state='SETUP_REQUIRED';realtime.message='Could not verify the private-channel schema. Check Supabase permissions and setup.'}
  }
 }
 const push=checks.find(c=>c.id==='push');
 if(push.state==='CONFIGURED'&&!await pushAvailable()){push.state='SETUP_REQUIRED';push.message='Install the optional web-push dependency and redeploy.'}
 const [emails,transcripts,providers,subscriptions,missingEmails,oldest]=await Promise.all([
  q('SELECT status,count(*) n FROM email_outbox GROUP BY status'),
  q('SELECT status,count(*) n FROM transcripts GROUP BY status'),
  one("SELECT count(*) n FROM provider_sync WHERE done=0"),
  one('SELECT count(*) n FROM push_subscriptions'),
  one("SELECT count(*) n FROM users WHERE active=1 AND (email IS NULL OR email='')"),
  one("SELECT min(created_at) oldest FROM email_outbox WHERE status='QUEUED'")
 ]);
 // Fixed response keys: only recognised statuses, never arbitrary stored text.
 const counts=(rows,states)=>Object.fromEntries(states.map(s=>[s,Number(rows.find(r=>r.status===s)?.n||0)]));
 return {as_of:clock(),checks,queues:{
  email:counts(emails,['QUEUED','SENDING','ACCEPTED','DELIVERED','FAILED','UNCERTAIN','BOUNCED','BLOCKED','DEFERRED','CANCELLED']),
  oldest_email_queued_at:oldest?.oldest||null,
  transcripts:counts(transcripts,['QUEUED','RUNNING','DONE','FAILED']),
  provider_pending:Number(providers.n),
  push_subscriptions:Number(subscriptions.n),
  active_users_without_email:Number(missingEmails.n)
 }};
}
