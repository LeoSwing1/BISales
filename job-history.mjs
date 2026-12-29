// Persist operational evidence without storing credentials or provider payloads.
import {randomUUID} from 'node:crypto';
const names=new Set(['email','push','provider']);
const actions=['JOB_STARTED','JOB_FINISHED','JOB_FAILED'];
const safeResult=r=>{
 const out={};
 for(const k of ['configured','enabled'])if(typeof r?.[k]==='boolean')out[k]=r[k];
 for(const k of ['processed','accepted','checked','delivered','escalated'])if(Number.isSafeInteger(r?.[k])&&r[k]>=0)out[k]=r[k];
 return out;
};
export function jobHistory({q,run,now}){
 async function record(action,actor,detail){
  await run('INSERT INTO events(actor_id,action,detail,created_at) VALUES(?,?,?,?)',actor??null,action,JSON.stringify(detail),now());
 }
 async function execute(name,source,actor,fn){
  if(!names.has(name)||!['scheduled-endpoint','admin','worker'].includes(source))throw new Error('Invalid job');
  const run_id=randomUUID(),start=Date.now(),base={run_id,name,source};
  await record('JOB_STARTED',actor,base);
  try{
   const result=await fn();
   await record('JOB_FINISHED',actor,{...base,duration_ms:Date.now()-start,result:safeResult(result)});
   return result;
  }catch(e){
   await record('JOB_FAILED',actor,{...base,duration_ms:Date.now()-start});
   throw e;
  }
 }
 async function recent(){
  const rows=await q("SELECT action,detail,created_at FROM events WHERE action IN (?,?,?) ORDER BY id DESC LIMIT 120",...actions);
  const runs=new Map();
  for(const row of rows){
   let d;try{d=JSON.parse(row.detail)}catch{continue}
   if(!names.has(d.name)||typeof d.run_id!=='string')continue;
   const old=runs.get(d.run_id)||{run_id:d.run_id,name:d.name,source:d.source};
   if(row.action==='JOB_STARTED')old.started_at=row.created_at;
   else{old.status=row.action==='JOB_FINISHED'?'FINISHED':'FAILED';old.finished_at=row.created_at;old.duration_ms=d.duration_ms;old.result=safeResult(d.result)}
   runs.set(d.run_id,old);
  }
  return [...runs.values()].slice(0,30).map(r=>({...r,status:r.status||'STARTED'}));
 }
 return {execute,recent};
}
