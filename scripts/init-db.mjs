import {openDatabase} from '../database.mjs';
import {safePgError} from '../postgres.mjs';
import {randomBytes,scryptSync} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
let db;
try{
 if(process.env.VERCEL==='1')throw new Error('Run this one-time setup locally, not on Vercel.');
 db=await openDatabase(root);
 const result=await db.tx(async()=>{
  if(await db.one("SELECT id FROM users WHERE role='ADMIN' AND active=1 LIMIT 1"))return 'An active administrator already exists. No accounts or passwords changed.';
  if(await db.one('SELECT id FROM users LIMIT 1'))throw new Error('Existing users but no active administrator. Stop and use authorized account recovery.');
  const username=(process.env.BI_ADMIN_USERNAME||'admin').trim().toLowerCase();
  const password=process.env.BI_ADMIN_PASSWORD||'';
  if(!/^[a-z0-9_.-]{3,64}$/.test(username))throw new Error('Invalid bootstrap username (3–64 characters).');
  if(password.length<12||password.length>128)throw new Error('Set a unique BI_ADMIN_PASSWORD (12–128 characters) temporarily in local .env, then rerun db:init.');
  const salt=randomBytes(16).toString('hex');const digest=salt+':'+scryptSync(password,salt,64).toString('hex');
  await db.run('INSERT INTO users(username,name,pass,role) VALUES(?,?,?,?)',username,'BI Administrator',digest,'ADMIN');
  return 'Administrator created. Remove the temporary local bootstrap credentials; no password is stored in plaintext in the database.';
 });
 console.log('Schema initialized. '+result);
}catch(e){console.error('Setup stopped:',e.code?safePgError(e):e.message);process.exitCode=1}finally{if(db?.close)await db.close()}
