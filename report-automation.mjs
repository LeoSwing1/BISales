// Daily reports use server records and the same role boundaries as the workspace.
import {dayBounds,istDay} from './productivity.mjs';
export function reportAutomation({q,one,mail}){
 let lastCompletedRoster='';
 async function summary(recipient,day){
  const [from,to]=dayBounds(day),role=recipient.role;
  const global=['ADMIN','MANAGER'].includes(role),own=role==='ASSOCIATE';
  const scope=global?['1=1',[]]:own?['c.agent_id=?',[recipient.id]]:['c.team_id=?',[recipient.team_id??-1]];
  const [cs,ca]=scope;
  const calls=await one(`SELECT count(*) started, count(DISTINCT CASE WHEN c.phase='DONE' AND c.outcome='CONNECTED' AND c.ended_at>=? AND c.ended_at<? THEN c.lead_id END) connected FROM calls c WHERE ${cs} AND c.started_at>=? AND c.started_at<?`,from,to,...ca,from,to);
  const completed=await one(`SELECT count(*) n FROM calls c WHERE ${cs} AND c.phase='DONE' AND c.ended_at>=? AND c.ended_at<?`,...ca,from,to);
  const salesScope=global?['1=1',[]]:own?['agent_id=?',[recipient.id]]:['team_id=?',[recipient.team_id??-1]];
  const sales=await one(`SELECT count(*) n,COALESCE(sum(amount_paise),0) amount FROM sales WHERE ${salesScope[0]} AND approved_at>=? AND approved_at<?`,...salesScope[1],from,to);
  const auditScope=role==='AUDITOR'?['a.auditor_id=?',[recipient.id]]:scope;
  const audits=await one(`SELECT count(*) n,round(avg(a.total),1) quality FROM audits a JOIN calls c ON c.id=a.call_id WHERE ${auditScope[0]} AND a.created_at>=? AND a.created_at<?`,...auditScope[1],from,to);
  const label=global?'All teams':own?'Your activity':role==='AUDITOR'?'Your audit activity':'Your assigned team';
  if(role==='AUDITOR')return {label,message:`${recipient.name} · ${day} IST\nYour completed audits: ${audits.n}\nAverage audit score: ${audits.quality??'—'}\nReview your audit workspace for details.`};
  return {label,message:`${recipient.name} · ${day} IST\nScope: ${label}\nCalls started: ${calls.started}\nCalls completed: ${completed.n}\nDistinct connected customers (calls started that day): ${calls.connected}\nVerified sales: ${sales.n}\nApproved revenue: ₹${(Number(sales.amount)/100).toFixed(2)}\nAudits recorded: ${audits.n}\nAverage audit score: ${audits.quality??'—'}\nFigures reflect saved portal records.`};
 }
 async function enqueueRecent(now=Date.now()){
  const today=istDay(now);
  const people=await q("SELECT id,name,role,team_id FROM users WHERE active=1 AND email<>'' AND (role IN ('ADMIN','MANAGER','ASSOCIATE') OR (role IN ('TL','AUDITOR') AND team_id IS NOT NULL))");
  const roster=today+':'+people.map(p=>[p.id,p.role,p.team_id].join(',')).sort().join(';');if(lastCompletedRoster===roster)return;
  // Recover up to seven completed calendar days after a worker outage. Weekends are skipped.
  for(let offset=7;offset>=1;offset--){
   const day=istDay(now-offset*86400000);
   if([0,6].includes(new Date(day+'T12:00:00Z').getUTCDay()))continue;
   for(const person of people){
    const kind=person.role==='ASSOCIATE'?'PRODUCTIVITY_SUMMARY':person.role==='AUDITOR'?'AUDIT_DAILY_SUMMARY':person.role==='TL'?'TEAM_DAILY_SUMMARY':'DAILY_SUMMARY';
    // mail.queue uses a deterministic key, preserving existing sends and avoiding duplicates.
    const {label,message}=await summary(person,day);
    await mail.queue(person.id,kind,day,`Daily sales report · ${day} · ${label}`,message);
   }
  }
  lastCompletedRoster=roster;
 }
 async function health(){
  const since=new Date(Date.now()-7*86400000).toISOString();
  const states=await q("SELECT kind,status,count(*) n,max(updated_at) latest FROM email_outbox WHERE created_at>=? AND kind IN ('DAILY_SUMMARY','TEAM_DAILY_SUMMARY','AUDIT_DAILY_SUMMARY','PRODUCTIVITY_SUMMARY') GROUP BY kind,status ORDER BY kind,status",since);
  const missing=await one("SELECT count(*) n FROM users WHERE active=1 AND (email IS NULL OR email='')");
  return {window_days:7,states,active_accounts_without_email:missing.n};
 }
 return {enqueueRecent,health};
}
