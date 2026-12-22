// Follow-up agenda reads canonical lead records; read/dismiss of the reminder is
// intentionally independent of the scheduled callback. All date buckets use IST.
import {istDay,dayBounds} from './productivity.mjs';
export const followupBuckets=['all','overdue','today','upcoming'];
export async function followupAgenda({q,one,scope,check},u,params,at=Date.now()){
 check(u.role!=='AUDITOR','Follow-up agenda is available to sales and supervisors',403);
 const bucket=params.get('bucket')||'all',rawOffset=params.get('offset')||'0';
 check(followupBuckets.includes(bucket),'Invalid follow-up filter');
 check(/^\d{1,6}$/.test(rawOffset),'Invalid offset');
 const offset=Number(rawOffset),limit=30,day=istDay(at),[start,end]=dayBounds(day);
 const [scopeWhere,args]=scope(u,'lead','l');
 const where=`${scopeWhere} AND l.follow_up IS NOT NULL AND l.dnc=0 AND l.status NOT IN ('SALE','LOST','DNC')`;
 const totals=await one(`SELECT count(*) AS total,
  COALESCE(sum(CASE WHEN l.follow_up<? THEN 1 ELSE 0 END),0) AS overdue,
  COALESCE(sum(CASE WHEN l.follow_up>=? AND l.follow_up<? THEN 1 ELSE 0 END),0) AS today,
  COALESCE(sum(CASE WHEN l.follow_up>=? THEN 1 ELSE 0 END),0) AS upcoming
  FROM leads l WHERE ${where}`,start,start,end,end,...args);
 const filters={all:['',[]],overdue:[' AND l.follow_up<?',[start]],today:[' AND l.follow_up>=? AND l.follow_up<?',[start,end]],upcoming:[' AND l.follow_up>=?',[end]]};
 const [extra,dates]=filters[bucket];
 const rows=await q(`SELECT l.id,l.business,l.phone,l.status,l.follow_up,l.eligible,l.owner_id,u.name AS owner_name
  FROM leads l LEFT JOIN users u ON u.id=l.owner_id WHERE ${where}${extra}
  ORDER BY l.follow_up,l.id LIMIT ? OFFSET ?`,...args,...dates,limit,offset);
 return {day,as_of:new Date(at).toISOString(),bucket,offset,limit,total:Number(bucket==='all'?totals.total:totals[bucket]),counts:{all:Number(totals.total),overdue:Number(totals.overdue),today:Number(totals.today),upcoming:Number(totals.upcoming)},rows:rows.map(r=>({...r,bucket:r.follow_up<start?'overdue':r.follow_up<end?'today':'upcoming',due:r.follow_up<=new Date(at).toISOString()}))};
}
