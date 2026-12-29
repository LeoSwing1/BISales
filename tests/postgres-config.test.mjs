import {EventEmitter} from 'node:events';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {databaseMode,postgresConfig,pgTransaction,safePgError} from '../postgres.mjs';
import {postgresSQL} from '../database.mjs';
const uri='postgresql://postgres.example:Some%40pass%3Aword@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=verify-full';
test('cloud mode requires a URL and does not silently fall back',()=>{assert.equal(databaseMode({}),'sqlite');assert.equal(databaseMode({DATABASE_URL:uri}),'postgres');assert.throws(()=>databaseMode({BI_DATABASE_MODE:'postgres'}),/No SQLite fallback/);assert.throws(()=>databaseMode({BI_DATABASE_MODE:'sqlite',DATABASE_URL:uri}),/conflicts/)});
test('pooler URI parsing, encoded password and verified TLS',()=>{const p=postgresConfig({DATABASE_URL:uri});assert.equal(p.config.port,6543);assert.equal(p.config.password,'Some@pass:word');assert.equal(p.config.user,'postgres.example');assert.equal(p.connectionMode,'supabase-transaction-pooler');assert.equal(p.config.ssl.rejectUnauthorized,true);assert.equal(postgresConfig({DATABASE_URL:uri.replace(':6543',':5432')}).connectionMode,'supabase-session-pooler');assert.ok(!('options' in p.config));});
test('reject placeholders and insecure remote TLS, without leaking credentials',()=>{assert.throws(()=>postgresConfig({DATABASE_URL:uri.replace('Some%40pass%3Aword','[YOUR-DATABASE-PASSWORD]')}),/placeholder/);assert.throws(()=>postgresConfig({DATABASE_URL:uri.replace('verify-full','disable')}),/TLS is mandatory/);assert.equal(postgresConfig({DATABASE_URL:'postgresql://test:pass@localhost:5432/test?sslmode=disable'}).config.ssl,false);assert.ok(!safePgError(Object.assign(new Error(uri),{code:'28P01'})).includes('Some'));});
test('transaction pooler setup is scoped, committed and released',async()=>{const seen=[];const client=Object.assign(new EventEmitter(),{query:async sql=>{seen.push(sql);return {rows:[{id:1}]}},release:e=>seen.push(e?'bad release':'release')});const pool={connect:async()=>client};await pgTransaction(pool,c=>c.query('SELECT 1'),{lock:true});assert.deepEqual(seen,['BEGIN','SET LOCAL search_path TO bi_sales, pg_catalog','SELECT pg_advisory_xact_lock(782114)','SELECT 1','COMMIT','release']);});
test('failed queries roll back, release, and keep the original error',async()=>{const seen=[];const error=new Error('test error');const c=Object.assign(new EventEmitter(),{query:async s=>{seen.push(s);if(s==='FAIL')throw error},release:()=>seen.push('release')});await assert.rejects(pgTransaction({connect:async()=>c},x=>x.query('FAIL')),e=>e===error);assert.deepEqual(seen,['BEGIN','SET LOCAL search_path TO bi_sales, pg_catalog','FAIL','ROLLBACK','release']);});
test('SQLite parameter and tag query translation',()=>{assert.equal(postgresSQL('SELECT 1 FROM json_each(l.tags) WHERE lower(value)=lower(?) AND l.name LIKE ?'),'SELECT 1 FROM jsonb_array_elements_text(l.tags::jsonb) AS json_each_value(value) WHERE lower(value)=lower($1) AND l.name ILIKE $2');});

import {rootCertificates} from 'node:tls';
import {X509Certificate} from 'node:crypto';
const publicCA=rootCertificates[0];
const encodedCA=Buffer.from(publicCA).toString('base64');
test('inline CA works without a certificate file and preserves strict TLS',()=>{
 const {config}=postgresConfig({DATABASE_URL:uri,BI_PG_CA_BASE64:encodedCA,BI_PG_CA_FILE:'/missing/cert.crt'});
 assert.equal(config.ssl.rejectUnauthorized,true);
 assert.equal(new X509Certificate(config.ssl.ca).fingerprint256,new X509Certificate(publicCA).fingerprint256);
});
test('invalid inline CA fails closed and diagnostics do not expose values',()=>{
 for(const value of ['not-valid-base64!',Buffer.from('not a certificate').toString('base64')]){
  assert.throws(()=>postgresConfig({DATABASE_URL:uri,BI_PG_CA_BASE64:value}),e=>safePgError(e)==='Invalid PostgreSQL CA certificate. Check BI_PG_CA_BASE64.');
 }
});
test('legacy missing certificate path still fails closed',()=>{
 assert.throws(()=>postgresConfig({DATABASE_URL:uri,BI_PG_CA_FILE:'/missing/cert.crt'}),/Cannot read PostgreSQL CA certificate/);
});

test('tag filters expose the SQLite value column in PostgreSQL for every subquery',()=>{
 const sql=postgresSQL('SELECT 1 FROM json_each(c.tags) WHERE lower(value)=lower(?) OR EXISTS (SELECT 1 FROM audits a,json_each(a.quality_tags) WHERE lower(value)=lower(?))');
 assert.equal((sql.match(/AS json_each_value\(value\)/g)||[]).length,2);
 assert.match(sql,/lower\(value\)=lower\(\$2\)/);
});
