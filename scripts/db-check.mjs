import {postgresConfig,pgDriver,pgTransaction,safePgError} from '../postgres.mjs';
const tables=['teams','users','sessions','leads','calls','audits','comments','notifications','events','sales','targets','reminders','transcripts','provider_sync','campaigns','campaign_leads','campaign_calls','procurement','coaching','speaker_reviews','communications','payouts','auth_limits','password_tokens','email_outbox','daily_targets','recording_drafts','activity_alerts','client_payments','project_handovers','audit_assignments','push_subscriptions','tag_catalog','workday_exceptions','call_insights','work_sessions','employee_availability','daily_workdays','incentive_awards','reporting_lines','team_messages','score_reviews','profile_preferences','reporting_assignments','notification_preferences','system_incidents','team_work_items','team_work_replies','team_work_completions'];
let pool;
try{
 const {config,connectionMode}=postgresConfig();const {Pool}=await pgDriver();pool=new Pool({...config,max:1});
 pool.on('error',e=>console.error('Idle database connection lost:',safePgError(e)));
 await pgTransaction(pool,async client=>{
  const info=(await client.query('SELECT current_database() AS database, current_setting(\'server_version\') AS version, (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS backend_tls')).rows[0];
  console.log('CONNECTED:',connectionMode,'| Database:',info.database,'| PostgreSQL:',info.version);
  console.log('Client TLS certificate verification:',config.ssl?'enabled':'disabled (local only)');
  const exists=(await client.query("SELECT to_regnamespace('bi_sales') IS NOT NULL AS present")).rows[0].present;
  if(!exists){console.log('BI Sales schema does not exist yet. Use migration for existing records, or npm run db:init for a new installation.');return}
  const counts={};const missing=[];
  for(const t of tables){const found=(await client.query('SELECT to_regclass($1) IS NOT NULL AS present',['bi_sales.'+t])).rows[0].present;if(!found){missing.push(t);continue}counts[t]=(await client.query(`SELECT count(*) AS n FROM bi_sales.${t}`)).rows[0].n}
  console.log('BI Sales table counts (read-only):');console.table(counts);
  if(missing.length){console.log('Missing tables:',missing.join(', '),'— Run npm run db:migrate for an existing database.');process.exitCode=1;}
  else console.log('All '+tables.length+' BI Sales tables are present.');
 });
}catch(e){console.error('Database check failed:',safePgError(e));process.exitCode=1}
finally{if(pool)await pool.end()}
