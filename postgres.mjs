import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {X509Certificate} from 'node:crypto';

// Credentials never leave the server. Do not log the connection configuration.
export function databaseMode(env=process.env){
 const mode=(env.BI_DATABASE_MODE||'auto').trim().toLowerCase();
 if(!['auto','sqlite','postgres'].includes(mode))throw new Error('BI_DATABASE_MODE must be auto, sqlite or postgres.');
 const has=!!env.DATABASE_URL?.trim();
 if(mode==='postgres'&&!has)throw new Error('PostgreSQL selected but DATABASE_URL is missing. No SQLite fallback.');
 if(mode==='sqlite'&&has)throw new Error('SQLite mode conflicts with DATABASE_URL. Clear the URL or select postgres.');
 return has?'postgres':'sqlite';
}
export function postgresConfig(env=process.env){
 if(databaseMode(env)!=='postgres')throw new Error('Configure DATABASE_URL for PostgreSQL first.');
 const raw=env.DATABASE_URL.trim();
 if(/\[YOUR-DATABASE-PASSWORD\]|YOUR_DATABASE_PASSWORD|YOUR-DATABASE-PASSWORD/i.test(raw))throw new Error('Replace the database password placeholder in .env.');
 let u;try{u=new URL(raw)}catch{throw new Error('Invalid DATABASE_URL. Copy the PostgreSQL connection URI from Supabase.');}
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.hostname||!u.username||!u.password||u.pathname.length<2||u.hash)throw new Error('DATABASE_URL must contain a PostgreSQL host, user, encoded password and database.');
 let user,password,database;try{user=decodeURIComponent(u.username);password=decodeURIComponent(u.password);database=decodeURIComponent(u.pathname.slice(1))}catch{throw new Error('Invalid URL encoding in DATABASE_URL. Percent-encode special password characters.');}
 if(!password||/\[YOUR-DATABASE-PASSWORD\]|YOUR_DATABASE_PASSWORD|YOUR-DATABASE-PASSWORD/i.test(password))throw new Error('Replace the database password placeholder in .env.');
 const port=Number(u.port||5432);
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid PostgreSQL port.');
 const loopback=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
 const sslmode=u.searchParams.get('sslmode');
 if(sslmode&&!['require','verify-ca','verify-full','disable'].includes(sslmode))throw new Error('Unsupported sslmode. Use verify-full (recommended).');
 if(sslmode==='disable'&&!loopback)throw new Error('TLS is mandatory for remote PostgreSQL.');
 const caFile=env.BI_PG_CA_FILE||u.searchParams.get('sslrootcert');
 let ssl=sslmode==='disable'?false:{rejectUnauthorized:true};
 // Cloud deployments can supply the public CA as Base64, independent of file tracing.
 // Prefer explicit inline trust material to any stale file path; never silently fall back
 // when the supplied trust material is malformed.
 if(ssl&&env.BI_PG_CA_BASE64?.trim()){
  try{
   const encoded=env.BI_PG_CA_BASE64.replace(/\s/g,'');
   if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))throw new Error('invalid encoding');
   const pem=Buffer.from(encoded,'base64').toString('utf8');
   const certificates=pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)||[];
   if(!certificates.length||pem.replace(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,'').trim())throw new Error('invalid certificate');
   for(const cert of certificates)new X509Certificate(cert);
   ssl.ca=certificates.join('\n')+'\n';
  }catch{throw new Error('Invalid PostgreSQL CA certificate. Check BI_PG_CA_BASE64.');}
 }else if(ssl&&caFile){try{ssl.ca=readFileSync(caFile,'utf8')}catch{throw new Error('Cannot read PostgreSQL CA certificate. Check BI_PG_CA_FILE.');}}
 // Pass discrete properties so pg URI parsing cannot override verified TLS or session settings.
 const config={host:u.hostname==='[::1]'?'::1':u.hostname,port,user,password,database,ssl,connectionTimeoutMillis:10000,application_name:'bi-sales'};
 return {config,connectionMode:u.hostname.endsWith('.pooler.supabase.com')?(port===6543?'supabase-transaction-pooler':'supabase-session-pooler'):'postgresql'};
}
export async function pgDriver(){try{return await import('pg')}catch{throw new Error('PostgreSQL driver unavailable. Run npm install pg@8 in the BI Sales project folder.');}}
export function safePgError(error){
 const code=error?.code;
 if(code==='28P01'||code==='28000')return 'Authentication failed. Check the database password and pooler username.';
 if(['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ETIMEDOUT','ENETUNREACH','EHOSTUNREACH'].includes(code))return `Database connection failed (${code}). Check pooler address, network and project status.`;
 if(['SELF_SIGNED_CERT_IN_CHAIN','UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','CERT_HAS_EXPIRED','ERR_TLS_CERT_ALTNAME_INVALID'].includes(code))return 'TLS verification failed. Obtain the official database CA certificate and configure BI_PG_CA_BASE64 or BI_PG_CA_FILE; do not disable verification.';
 if(code==='42P01'||code==='3F000'||code==='42703')return 'BI Sales schema is missing or outdated. Run npm run db:migrate (existing database) or npm run db:init (new database) locally.';
 if(code==='42501')return 'Database permission denied. Use an authorized database role with the necessary BI Sales schema permissions.';
 if(code==='3D000')return 'Database not found. Check the URI database name.';
 // For our local config errors, the message is already safe; never print provider error strings.
 if(!code&&error instanceof Error&&/^(BI_DATABASE_MODE|PostgreSQL selected|SQLite mode|Configure DATABASE_URL|Replace the database|Invalid DATABASE_URL|DATABASE_URL must|Invalid URL encoding|Invalid PostgreSQL|Unsupported sslmode|TLS is mandatory|Cannot read PostgreSQL|Invalid PostgreSQL CA certificate|PostgreSQL driver unavailable)/.test(error.message))return error.message;
 return `PostgreSQL operation failed${typeof code==='string'&&/^[A-Z0-9_]+$/.test(code)?' ('+code+')':''}. Check the project connection and database logs.`;
}
// A transaction pooler may assign a different PostgreSQL server session on every
// transaction. Set search_path only inside the transaction, never in startup options.
export async function pgTransaction(pool,fn,{lock=false}={}){
 const client=await pool.connect();let failed;
 // Checked-out clients can emit errors between queries. Discard a broken
 // connection and propagate the failure to the transaction caller.
 const onClientError=error=>{failed=error};
 client.on('error',onClientError);
 try{
  await client.query('BEGIN');await client.query('SET LOCAL search_path TO bi_sales, pg_catalog');
  if(lock)await client.query('SELECT pg_advisory_xact_lock(782114)');
  const result=await fn(client);if(failed)throw failed;
  await client.query('COMMIT');if(failed)throw failed;return result
 }catch(e){if(!failed){try{await client.query('ROLLBACK')}catch(rollback){failed=rollback}}throw failed||e}
 finally{client.release(failed);client.removeListener('error',onClientError)}
}
export async function initializePostgres(pool,root){return pgTransaction(pool,async client=>{await client.query(readFileSync(join(root,'schema.postgres.sql'),'utf8'))},{lock:true})}
