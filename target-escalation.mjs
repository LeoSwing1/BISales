// Review and escalation use the existing immutable activity history and deduplicated email outbox.
import {dayBounds,istDay} from './productivity.mjs';
export function targetEscalation({q,one,run,tx,now,check,num,str,high,event,mail,databaseMode}){
 const jsonField=(name)=>databaseMode==='postgres'?`(detail::jsonb ->> '${name}')`:`CAST(json_extract(detail,'$.${name}') AS TEXT)`;
 const reviewed=async(id,day)=>one("SELECT id,actor_id,created_at,detail FROM events WHERE action='TARGET_REVIEWED' AND "+jsonField('agent_id')+"=? AND "+jsonField('day')+"=? ORDER BY id DESC LIMIT 1",String(id),day);
 const escalated=async(id,day)=>one("SELECT id FROM events WHERE action='TARGET_ESCALATED' AND "+jsonField('agent_id')+"=? AND "+jsonField('day')+"=? LIMIT 1",String(id),day);
 async function metrics(id,day){
  const [from,to]=dayBounds(day);
  const c=await one("SELECT count(DISTINCT lead_id) n FROM calls WHERE agent_id=? AND phase='DONE' AND outcome='CONNECTED' AND ended_at>=? AND ended_at<?",id,from,to);
  const historical=await one('SELECT target FROM daily_workdays WHERE agent_id=? AND day=?',id,day);
  const target=historical?.target??(await one('SELECT target FROM daily_targets WHERE agent_id=?',id))?.target??30;
  const excused=!!await one('SELECT agent_id FROM workday_exceptions WHERE agent_id=? AND day=?',id,day);
  return {connected:Number(c.n),target:Number(target),excused};
 }
 async function process(){
  const cutoff=new Date(Date.now()-86400000).toISOString();
  const oldest=new Date(Date.now()-7*86400000).toISOString();
  let count=0,offset=0;
  while(true){
  const alerts=await q('SELECT a.agent_id,a.day,u.name,u.team_id FROM activity_alerts a JOIN users u ON u.id=a.agent_id WHERE a.created_at<=? AND a.created_at>=? AND u.active=1 ORDER BY a.created_at,a.agent_id LIMIT 500 OFFSET ?',cutoff,oldest,offset);
  for(const a of alerts){
   await tx(async()=>{
    // Serialize concurrent scheduled invocations for this employee/day on PostgreSQL.
    if(databaseMode==='postgres')await q('SELECT pg_advisory_xact_lock(?,?)',a.agent_id,Number(a.day.replaceAll('-','')));
    if(await reviewed(a.agent_id,a.day)||await escalated(a.agent_id,a.day))return;
    const d=await metrics(a.agent_id,a.day);if(d.excused||d.connected>=d.target)return;
    const managers=await q("SELECT u.id,u.name FROM reporting_assignments r JOIN users u ON (u.id=r.manager_id OR u.id=r.tl_id) WHERE r.employee_id=? AND u.active=1 AND u.team_id=?",a.agent_id,a.team_id??-1);
    const admins=await q("SELECT id FROM users WHERE active=1 AND role='ADMIN'");
    const message=`${a.name} · ${a.day} IST: ${d.connected}/${d.target} distinct connected customers. No management review is recorded after 24 hours. Assigned supervisors: ${managers.map(m=>m.name).join(', ')||'none'}. Please review workload, leave and reporting before taking action.`;
    await event({id:null},'TARGET_ESCALATED',null,null,{agent_id:a.agent_id,day:a.day,team_id:a.team_id,system:true});
    for(const admin of admins){await run('INSERT INTO notifications(user_id,message,created_at) VALUES(?,?,?)',admin.id,message,now());await mail.queue(admin.id,'TARGET_ESCALATION',a.day+':'+a.agent_id,'Sales target review overdue · '+a.day,message)}
    count++;
   });
  }
  if(alerts.length<500)break;offset+=alerts.length;
  }
  return count;
 }
 async function handle(req,res,u,p,m,url,{input,json}){
  if(p==='/api/target-reviews'&&m==='GET'){
   check(high(u)||u.role==='TL','Supervisor required',403);
   const scope=u.role==='ADMIN'?'1=1':'u.team_id=?',args=u.role==='ADMIN'?[]:[u.team_id??-1];
   const rows=await q('SELECT a.agent_id,a.day,a.created_at,u.name,u.team_id FROM activity_alerts a JOIN users u ON u.id=a.agent_id WHERE '+scope+' ORDER BY a.day DESC LIMIT 200',...args);
   const result=[];for(const a of rows){const [d,r,e]=await Promise.all([metrics(a.agent_id,a.day),reviewed(a.agent_id,a.day),escalated(a.agent_id,a.day)]);result.push({...a,...d,reviewed_at:r?.created_at??null,escalated:!!e})}
   return json(res,200,result),true;
  }
  if(p==='/api/target-reviews'&&m==='POST'){
   check(high(u)||u.role==='TL','Supervisor required',403);
   const b=await input(req),id=num(b.agent_id),day=str(b.day,10),note=str(b.note,1000);dayBounds(day);check(note,'Enter a review note');
   const a=await one("SELECT id,team_id FROM users WHERE id=? AND role='ASSOCIATE'",id);
   check(a&&(u.role==='ADMIN'||u.team_id!=null&&a.team_id===u.team_id),'Associate not found',404);
   await tx(async()=>{
    if(databaseMode==='postgres')await q('SELECT pg_advisory_xact_lock(?,?)',id,Number(day.replaceAll('-','')));
    check(await one('SELECT agent_id FROM activity_alerts WHERE agent_id=? AND day=?',id,day),'Target alert not found',404);
    check(!await reviewed(id,day),'Review already recorded',409);
    await event(u,'TARGET_REVIEWED',null,null,{agent_id:id,day,note});
   });
   return json(res,200,{ok:true}),true;
  }
  return false;
 }
 return {process,handle};
}
