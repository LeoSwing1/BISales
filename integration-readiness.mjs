// Read-only configuration and database diagnostics. No provider requests are made.
export async function integrationReadiness({one,q,databaseMode,brevoConfigured,exotelEnabled,transcriptionEnabled,realtimeConfig,pushConfig,insightsEnabled},env=process.env) {
 const checks=[];
 const add=(id,label,state,detail,action)=>checks.push({id,label,state,detail,action});
 await one('SELECT 1 AS ok');
 add('database','Database','connected',databaseMode==='postgres'?'PostgreSQL answered this request.':'Local SQLite answered this request.','Verify the production database after each deployment.');
 let realtimeTable=false;
 if(databaseMode==='postgres'){
  try { await one('SELECT topic FROM realtime_channels LIMIT 1'); realtimeTable=true; } catch {}
 }
 const realtime=Boolean(realtimeConfig(env));
 add('realtime','Supabase Realtime',realtime&&realtimeTable?'verify':'pending',realtime&&realtimeTable?'Configuration and channel table present. Socket authorization has not been tested.':'Public configuration or channel table is missing.','Apply scripts/realtime.sql, configure the public anon JWT, then verify two sessions.');
 const counts=await q('SELECT status, count(*) AS n FROM email_outbox GROUP BY status');
 const queue=Object.fromEntries(counts.map(r=>[r.status,Number(r.n)]));
 add('brevo','Brevo email',brevoConfigured(env)?'verify':'pending',brevoConfigured(env)?'Credentials configured. Provider delivery is unverified.':'Brevo sender or API key is missing.','Use Email operations to send a test to your registered admin address, then check delivery.');
 const push=Boolean(pushConfig(env));
 add('push','Web Push',push?'verify':'pending',push?'VAPID configuration present. Device delivery is unverified.':'VAPID configuration is missing or invalid.','Configure VAPID keys, enable alerts on a supported device and verify a background notification.');
 add('exotel','Exotel',exotelEnabled()?'verify':'optional',exotelEnabled()?'Configuration present. Live calling and recordings are unverified.':'Calling provider is disabled or incomplete.','Enable only with an approved Exotel account and consented test call.');
 add('transcription','Transcription',transcriptionEnabled()?'verify':'optional',transcriptionEnabled()?'Configuration present. Audio processing is unverified.':'Transcription is disabled or incomplete.','Configure an approved OpenAI key and test authorized Hindi and English audio.');
 add('insights','AI review',insightsEnabled()?'verify':'optional',insightsEnabled()?'Configuration present. Review accuracy is unverified.':'AI review is disabled or incomplete.','Enable only with approved data processing; compare suggestions with human review.');
 const cron=Boolean(env.CRON_SECRET&&env.CRON_SECRET.length>=16);
 add('cron','Scheduled jobs',cron?'verify':'pending',cron?'Cron secret configured. Scheduler execution is unverified.':'CRON_SECRET is missing or too short.','Confirm Vercel cron schedules and successful executions in logs.');
 return {checks,emailQueue:queue,checkedAt:new Date().toISOString(),providerRequestsMade:false};
}
