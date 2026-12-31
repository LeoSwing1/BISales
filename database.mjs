import { DatabaseSync } from 'node:sqlite';
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync,mkdirSync } from 'node:fs';
import { dirname,join } from 'node:path';
import {databaseMode,postgresConfig,pgDriver,pgTransaction,initializePostgres,safePgError} from './postgres.mjs';
// A request-local transaction context keeps unrelated SQLite requests out of an open transaction.
function mutex(){let tail=Promise.resolve();return async fn=>{let release;const next=new Promise(r=>release=r),previous=tail;tail=next;await previous;try{return await fn()}finally{release()}}}
export function postgresSQL(sql){let n=0;return sql.replace(/json_each\(([a-z_.]+)\)/gi,'jsonb_array_elements_text($1::jsonb) AS json_each_value(value)').replace(/\bLIKE\b/g,'ILIKE').replace(/\?/g,()=>'$'+(++n))}
// Validate required columns in one round trip. Each EXISTS returns a boolean only.
export const schemaProbe='SELECT '+[
 ['users','id'],['users','email'],['email_outbox','id'],['auth_limits','key'],
 ['password_tokens','token_hash'],['daily_targets','agent_id'],['recording_drafts','call_id'],
 ['activity_alerts','agent_id'],['client_payments','id'],['project_handovers','sale_id'],
 ['audit_assignments','call_id'],['push_subscriptions','endpoint'],['tag_catalog','name'],
 ['workday_exceptions','agent_id'],['call_insights','call_id'],['work_sessions','session_hash'],
 ['employee_availability','agent_id'],['daily_workdays','agent_id'],['incentive_awards','agent_id'],['reporting_lines','employee_id'],['team_messages','id'],['score_reviews','id'],['profile_preferences','user_id'],['reporting_assignments','employee_id'],['notification_preferences','user_id'],['system_incidents','reference'],['team_work_items','id'],['team_work_replies','id'],['team_work_completions','item_id'],['notifications','source_key'],['notifications','kind']
].map(([table,column],i)=>'EXISTS(SELECT '+column+' FROM '+table+' LIMIT 1) AS probe_'+i).join(',');
const identityTables=new Set(['teams','users','leads','calls','audits','comments','notifications','events','sales','targets','reminders','campaigns','coaching','communications','client_payments','team_messages','score_reviews','team_work_items','team_work_replies']);
export async function openDatabase(root,{initialize=true}={}){const context=new AsyncLocalStorage(),lock=mutex();
if(databaseMode()==='sqlite'){const path=process.env.BI_DB_PATH||join(root,'data','sales.db');mkdirSync(dirname(path),{recursive:true});const db=new DatabaseSync(path);db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');db.exec(readFileSync(join(root,'schema.sqlite.sql'),'utf8'));if(!db.prepare('PRAGMA table_info(audits)').all().some(c=>c.name==='quality_tags'))db.exec("ALTER TABLE audits ADD COLUMN quality_tags TEXT NOT NULL DEFAULT '[]'");if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='email'))db.exec("ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''");db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(lower(email)) WHERE email<>''");if(!db.prepare('PRAGMA table_info(notifications)').all().some(c=>c.name==='source_key'))db.exec('ALTER TABLE notifications ADD COLUMN source_key TEXT');if(!db.prepare('PRAGMA table_info(notifications)').all().some(c=>c.name==='kind'))db.exec('ALTER TABLE notifications ADD COLUMN kind TEXT');db.exec('CREATE UNIQUE INDEX IF NOT EXISTS notifications_source_key ON notifications(source_key)');const exec=fn=>context.getStore()?Promise.resolve().then(fn):lock(fn);return {q:(s,...a)=>exec(()=>db.prepare(s).all(...a)),one:(s,...a)=>exec(()=>db.prepare(s).get(...a)),run:(s,...a)=>exec(()=>db.prepare(s).run(...a)),tx:fn=>lock(async()=>{db.exec('BEGIN IMMEDIATE');try{const value=await context.run(true,fn);db.exec('COMMIT');return value}catch(e){db.exec('ROLLBACK');throw e}}),mode:'sqlite',close:async()=>db.close()}}
// Optional dependency is only needed for cloud mode. Never silently fall back to SQLite.
const {config,connectionMode}=postgresConfig();const {Pool,types}=await pgDriver();
types.setTypeParser(20,v=>{const n=Number(v);if(!Number.isSafeInteger(n))throw new Error('Database integer exceeds safe range');return n});types.setTypeParser(1700,Number);
const pool=new Pool({...config,max:Math.min(20,Math.max(1,Number(process.env.BI_PG_POOL_SIZE)||(process.env.VERCEL==='1'||process.env.BI_SERVERLESS==='true'?2:4))),idleTimeoutMillis:30000,connectionTimeoutMillis:8000});
pool.on('error',e=>console.error('Idle database connection lost:',safePgError(e)));
try{if(initialize)await initializePostgres(pool,root);else await pgTransaction(pool,client=>client.query('SELECT 1'))}catch(e){await pool.end();throw e}
const query=async(s,a,write=false)=>{let sql=postgresSQL(s);const table=sql.match(/^INSERT INTO\s+([a-z_]+)/i)?.[1];if(write&&identityTables.has(table)&&!(/\bRETURNING\b/i.test(sql)))sql+=' RETURNING id';const execute=async target=>{const r=await target.query(sql,a);return write?{changes:r.rowCount,lastInsertRowid:r.rows[0]?.id}:r.rows};const target=context.getStore();return target?execute(target):pgTransaction(pool,execute)};
return {q:(s,...a)=>query(s,a),one:async(s,...a)=>(await query(s,a))[0],run:(s,...a)=>query(s,a,true),tx:fn=>pgTransaction(pool,c=>context.run(c,fn),{lock:true}),mode:'postgres',connectionMode,close:()=>pool.end()}}
