// Employee activity is visible to the employee and their authorized supervisors.
export function summarizeTeams(agents) {
 const groups=new Map();
 for(const a of agents){
  const key=a.team_id??null;
  if(!groups.has(key))groups.set(key,{team_id:key,team_name:a.team_name||'Unassigned team',members:0,excused:0,target:0,connected:0,attempts:0,connected_calls:0,remaining:0,met:0});
  const g=groups.get(key);g.members++;g.attempts+=a.attempts;g.connected_calls+=a.connected_calls;
  if(a.excused){g.excused++;continue}
  g.target+=a.target;g.connected+=a.connected;g.remaining+=Math.max(0,a.target-a.connected);
  if(a.connected>=a.target)g.met++;
 }
 return [...groups.values()].map(g=>({...g,status:g.members===g.excused?'EXCEPTION':g.met===g.members-g.excused?'TARGET_MET':'IN_PROGRESS'}));
}

export function employeeOverview({one,q,check}) {
 async function get(viewer,id){
  const person=await one('SELECT u.id,u.name,u.username,u.role,u.team_id,u.active,t.name team_name FROM users u LEFT JOIN teams t ON t.id=u.team_id WHERE u.id=?',id);
  check(person&&(viewer.id===person.id||viewer.role==='ADMIN'||(['MANAGER','TL'].includes(viewer.role)&&viewer.team_id!=null&&viewer.team_id===person.team_id)),'Employee not found',404);
  const day=new Date(Date.now()+19800000).toISOString().slice(0,10);
  const from=new Date(day+'T00:00:00+05:30').toISOString(),to=new Date(Date.parse(from)+86400000).toISOString();
  const restricted=viewer.role!=='ADMIN'&&viewer.id!==person.id;
  const [target,exception,counts,reporting,calls,leads,events]=await Promise.all([
   one('SELECT target FROM daily_targets WHERE agent_id=?',id),
   one('SELECT agent_id FROM workday_exceptions WHERE agent_id=? AND day=?',id,day),
   one("SELECT count(*) attempts,count(DISTINCT CASE WHEN outcome='CONNECTED' THEN lead_id END) connected FROM calls WHERE agent_id=? AND phase='DONE' AND ended_at>=? AND ended_at<?"+(restricted?' AND team_id=?':''),id,from,to,...(restricted?[person.team_id]:[])),
   one('SELECT r.manager_id,m.name manager_name,r.tl_id,t.name tl_name FROM reporting_assignments r LEFT JOIN users m ON m.id=r.manager_id LEFT JOIN users t ON t.id=r.tl_id WHERE r.employee_id=?',id),
   q('SELECT c.id,c.started_at,c.ended_at,c.phase,c.outcome,c.classification,l.business FROM calls c JOIN leads l ON l.id=c.lead_id WHERE c.agent_id=?'+(restricted?' AND c.team_id=?':'')+' ORDER BY c.started_at DESC,c.id DESC LIMIT 30',id,...(restricted?[person.team_id]:[])),
   q('SELECT id,business,status,follow_up,updated_at FROM leads WHERE owner_id=?'+(restricted?' AND team_id=?':'')+' ORDER BY updated_at DESC,id DESC LIMIT 30',id,...(restricted?[person.team_id]:[])),
   restricted?q("SELECT e.action,e.created_at FROM events e WHERE e.actor_id=? AND e.action IN ('LEAD_CREATED','LEAD_UPDATED','CALL_STARTED','CALL_DISPOSITION','CUSTOMER_ENTRY_SAVED') AND (e.lead_id IN (SELECT id FROM leads WHERE team_id=?) OR e.call_id IN (SELECT id FROM calls WHERE team_id=?)) ORDER BY e.id DESC LIMIT 50",id,person.team_id,person.team_id):q('SELECT action,created_at FROM events WHERE actor_id=? ORDER BY id DESC LIMIT 50',id)
  ]);
  return {person,day,reporting:reporting||null,metrics:{target:person.role==='ASSOCIATE'?(target?.target??30):null,excused:!!exception,attempts:counts.attempts,connected:counts.connected},calls,leads,events};
 }
 return {get};
}
