import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {scryptSync} from 'node:crypto';
import http from 'node:http';
test('one-time setup creates hashed admin and repeated runs do not reset credentials',()=>{
 const dir=mkdtempSync(join(tmpdir(),'bi-init-'));const path=join(dir,'sales.db');
 const env={...process.env,VERCEL:'',DATABASE_URL:'',BI_DATABASE_MODE:'sqlite',BI_DB_PATH:path,BI_ADMIN_USERNAME:'owner',BI_ADMIN_PASSWORD:'Test-provisioning-123'};
 const run=e=>spawnSync(process.execPath,['scripts/init-db.mjs'],{env:e,encoding:'utf8'});
 try{assert.equal(run({...env,BI_ADMIN_PASSWORD:''}).status,1);assert.equal(run(env).status,0);assert.equal(run({...env,BI_ADMIN_PASSWORD:'New-password-456'}).status,0);const db=new DatabaseSync(path);try{const rows=db.prepare('SELECT * FROM users').all();assert.equal(rows.length,1);assert.equal(rows[0].username,'owner');assert.equal(rows[0].role,'ADMIN');const [salt,hash]=rows[0].pass.split(':');assert.equal(scryptSync(env.BI_ADMIN_PASSWORD,salt,64).toString('hex'),hash)}finally{db.close()}}finally{rmSync(dir,{recursive:true,force:true})}
});
test('serverless handler fails closed with JSON instead of exiting on missing database mode',async()=>{
 const old=process.env.BI_DATABASE_MODE;process.env.BI_DATABASE_MODE='sqlite';
 const {default:handler}=await import('../api/handler.mjs');const s=http.createServer(handler);await new Promise(r=>s.listen(0,'127.0.0.1',r));try{const r=await fetch(`http://127.0.0.1:${s.address().port}/api/handler?__bi_route=health`);assert.equal(r.status,503);assert.equal((await r.json()).ok,false)}finally{await new Promise(r=>s.close(r));if(old===undefined)delete process.env.BI_DATABASE_MODE;else process.env.BI_DATABASE_MODE=old;delete process.env.BI_SERVERLESS}
});
