import {openDatabase} from '../database.mjs';
import {safePgError} from '../postgres.mjs';
import {fileURLToPath} from 'node:url';
let db;try{if(process.env.VERCEL==='1'||process.env.BI_DATABASE_MODE!=='postgres'||!process.env.DATABASE_URL)throw new Error('Run locally with BI_DATABASE_MODE=postgres and DATABASE_URL.');db=await openDatabase(fileURLToPath(new URL('../',import.meta.url)));console.log('Additive BI Sales migration complete. No existing users or passwords changed.');}catch(e){console.error('Migration failed:',e.code?safePgError(e):e.message);process.exitCode=1}finally{if(db)await db.close()}
