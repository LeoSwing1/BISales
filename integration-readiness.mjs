// Read-only configuration and database diagnostics. No provider requests are made.
//
// Every check reports one of five states. The vocabulary is deliberate: an
// administrator must be able to tell "we have entered the settings" apart from
// "we have proven it delivers", because configuration alone never proves delivery.
//
//   working    - the dependency answered this request.
//   unverified - configuration is complete; provider delivery is not yet proven.
//   configured - partially configured; a required piece is still missing.
//   failed     - a check that should have succeeded reported an error.
//   disabled   - intentionally off, or nothing has been configured.
export const READINESS_STATES = ['working', 'unverified', 'configured', 'failed', 'disabled'];

export const READINESS_LABELS = {
 working: 'Working',
 unverified: 'Unverified',
 configured: 'Configured',
 failed: 'Failed',
 disabled: 'Disabled'
};

export async function integrationReadiness({one,q,databaseMode,brevoConfigured,exotelEnabled,transcriptionEnabled,realtimeConfig,pushConfig,insightsEnabled},env=process.env) {
 const checks=[];
 const add=(id,label,state,detail,action)=>{
  if(!READINESS_STATES.includes(state))throw new Error('Unknown readiness state: '+state);
  checks.push({id,label,state,detail,action});
 };

 // A failing database must be reported on this page, not raised as a 500 that hides
 // every other check from the administrator trying to diagnose it.
 let databaseUp=false;
 try{ await one('SELECT 1 AS ok'); databaseUp=true; }catch{ databaseUp=false; }
 add('database','Database',databaseUp?'working':'failed',
  databaseUp?(databaseMode==='postgres'?'PostgreSQL answered this request.':'Local SQLite answered this request.')
            :'The database did not answer this request.',
  databaseUp?'Verify the production database after each deployment.'
            :'Check DATABASE_URL, the pooler host and TLS settings, then reload this page.');

 let realtimeTable=false;
 if(databaseUp&&databaseMode==='postgres'){
  try { await one('SELECT topic FROM realtime_channels LIMIT 1'); realtimeTable=true; } catch {}
 }
 const realtime=Boolean(realtimeConfig(env));
 add('realtime','Supabase Realtime',
  !realtime?'disabled':realtimeTable?'unverified':'configured',
  !realtime?'Optional live refresh is off. Permission-checked polling is the active path.'
   :realtimeTable?'Public configuration and the channel table are present. Socket authorization has not been tested.'
   :'Public configuration is present but the channel table is missing.',
  'Apply scripts/realtime.sql, configure the public anon JWT, then verify two sessions.');

 const counts=databaseUp?await q('SELECT status, count(*) AS n FROM email_outbox GROUP BY status').catch(()=>[]):[];
 const queue=Object.fromEntries(counts.map(r=>[r.status,Number(r.n)]));
 const brevo=brevoConfigured(env);
 // A non-empty FAILED column is the one piece of real delivery evidence available
 // without contacting the provider, so it outranks "configuration looks fine".
 const failedSends=Number(queue.FAILED||0);
 add('brevo','Brevo email',
  !brevo?'disabled':failedSends?'failed':'unverified',
  !brevo?'Brevo sender or API key is missing; the portal only drafts email.'
   :failedSends?failedSends+' queued message(s) were rejected by the provider.'
   :'Credentials configured. Provider delivery is unverified.',
  failedSends?'Open Email operations, read the recorded provider status and retry after fixing the sender or key.'
   :'Use Email operations to send a test to your registered admin address, then check delivery.');

 const push=Boolean(pushConfig(env));
 add('push','Web Push',push?'unverified':'disabled',
  push?'VAPID configuration present. Device delivery is unverified.':'VAPID configuration is missing or invalid.',
  'Configure VAPID keys, enable alerts on a supported device and verify a background notification.');

 add('exotel','Exotel',exotelEnabled()?'unverified':'disabled',
  exotelEnabled()?'Configuration present. Live calling and recordings are unverified.':'Calling provider is disabled or incomplete.',
  'Enable only with an approved Exotel account and consented test call.');

 add('transcription','Transcription',transcriptionEnabled()?'unverified':'disabled',
  transcriptionEnabled()?'Configuration present. Audio processing is unverified.':'Transcription is disabled or incomplete.',
  'Configure an approved OpenAI key and test authorized Hindi and English audio.');

 add('insights','AI review',insightsEnabled()?'unverified':'disabled',
  insightsEnabled()?'Configuration present. Review accuracy is unverified.':'AI review is disabled or incomplete.',
  'Enable only with approved data processing; compare suggestions with human review.');

 const cron=Boolean(env.CRON_SECRET&&env.CRON_SECRET.length>=16);
 add('cron','Scheduled jobs',cron?'unverified':'disabled',
  cron?'Cron secret configured. Scheduler execution is unverified.':'CRON_SECRET is missing or too short; scheduled endpoints will reject every call.',
  'Confirm Vercel cron schedules and successful executions in logs.');

 return {checks,emailQueue:queue,checkedAt:new Date().toISOString(),providerRequestsMade:false};
}
