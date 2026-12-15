import { DatabaseSync } from 'node:sqlite';
import { readFileSync,existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname,join,resolve } from 'node:path';
import {postgresConfig,pgDriver,pgTransaction,safePgError} from '../postgres.mjs';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const path=resolve(process.argv[2]||join(root,'data','sales.db'));
const tables=['teams','users','leads','calls','audits','comments','notifications','events','sales','targets','reminders','transcripts','provider_sync','campaigns','campaign_leads','campaign_calls','procurement','coaching','speaker_reviews','communications','payouts'];
if(!existsSync(path))throw new Error('Source SQLite file not found. Stop the Phase 04 server and use a verified backup.');
const db=new DatabaseSync(path,{readOnly:true});
try{
db.exec('BEGIN');
if(db.prepare('PRAGMA quick_check').all().some(r=>Object.values(r)[0]!=='ok'))throw new Error('SQLite source failed integrity check. Restore a verified backup.');
if(db.prepare('PRAGMA foreign_key_check').all().length)throw new Error('SQLite source contains invalid foreign keys. Resolve before migration.');
const present=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name));
for(const t of tables)if(!present.has(t))throw new Error(`Missing ${t}; start Phase 04 locally first to upgrade schema.`);
const counts=Object.fromEntries(tables.map(t=>[t,db.prepare(`SELECT count(*) n FROM ${t}`).get().n]));
console.log('Source row counts (sessions deliberately excluded):',counts);
if(!process.argv.includes('--inspect')){
if(!process.argv.includes('--apply'))throw new Error('Use --inspect to review or --apply to copy to an EMPTY PostgreSQL database.');
if(!process.env.DATABASE_URL)throw new Error('Set DATABASE_URL before applying migration.');
const {config}=postgresConfig();const {Pool}=await pgDriver();const pool=new Pool({...config,max:1});
try{await pgTransaction(pool,async client=>{await client.query(readFileSync(join(root,'schema.postgres.sql'),'utf8'));
for(const t of [...tables,'sessions']){const r=await client.query(`SELECT count(*) n FROM ${t}`);if(Number(r.rows[0].n)!==0)throw new Error(`Destination ${t} is not empty. Nothing copied.`)}
for(const t of tables){const cols=db.prepare(`PRAGMA table_info(${t})`).all().map(x=>x.name);if(!cols.every(c=>/^[a-z_]+$/.test(c)))throw new Error('Unexpected column');const sql=`INSERT INTO ${t} (${cols.join(',')}) VALUES (${cols.map((_,i)=>'$'+(i+1)).join(',')})`;for(const row of db.prepare(`SELECT ${cols.join(',')} FROM ${t}`).iterate())await client.query(sql,cols.map(k=>row[k] instanceof Uint8Array?Buffer.from(row[k]):row[k]));if(cols.includes('id'))await client.query(`SELECT setval(pg_get_serial_sequence('bi_sales.${t}','id'),COALESCE(max(id),1),count(*)>0) FROM ${t}`);const r=await client.query(`SELECT count(*) n FROM ${t}`);if(Number(r.rows[0].n)!==counts[t])throw new Error('Count mismatch in '+t)}
},{lock:true});console.log('Migration committed. Source is unchanged. All users must sign in again.');}catch(e){if(/^Destination |^Unexpected column|^Count mismatch/.test(e.message))throw e;throw new Error(safePgError(e))}finally{await pool.end()}
}
}catch(e){console.error('Migration stopped:',e.code?safePgError(e):e.message);process.exitCode=1}finally{db.close()}

