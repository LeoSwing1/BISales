// Reporting assignments are maintained by administrators during onboarding.
export function reportingAssignments({q,one,run,check,num,now,event,input,json}){
 async function validate(role,team,managerId,tlId){
  const manager=num(managerId)||null,tl=num(tlId)||null;
  if(manager){const r=await one("SELECT id FROM users WHERE id=? AND active=1 AND role='MANAGER' AND team_id=?",manager,team);check(r,'Choose an active manager in the selected team')}
  if(tl){const r=await one("SELECT id FROM users WHERE id=? AND active=1 AND role='TL' AND team_id=?",tl,team);check(r,'Choose an active team leader in the selected team')}
  if(role==='ASSOCIATE')check(manager&&tl,'Assign both a manager and a team leader');
  return {manager,tl};
 }
 async function save(id,role,team,managerId,tlId,actor){
  const {manager,tl}=await validate(role,team,managerId,tlId);
  check(id!==manager&&id!==tl,'An account cannot report to itself');
  await run('INSERT INTO reporting_assignments(employee_id,manager_id,tl_id,updated_by,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(employee_id) DO UPDATE SET manager_id=excluded.manager_id,tl_id=excluded.tl_id,updated_by=excluded.updated_by,updated_at=excluded.updated_at',id,manager,tl,actor.id,now());
  await event(actor,'REPORTING_LINE_UPDATED',null,null,{target_user_id:id,manager_id:manager,tl_id:tl});
 }
 async function route(req,res,u,p,m){
  if(p==='/api/reporting-assignments'&&m==='GET'){
   const rows=await q(`SELECT r.*,m.name manager_name,t.name tl_name FROM reporting_assignments r
    LEFT JOIN users m ON m.id=r.manager_id LEFT JOIN users t ON t.id=r.tl_id
    ${u.role==='ADMIN'?'':'WHERE r.employee_id=?'}`,...(u.role==='ADMIN'?[]:[u.id]));
   json(res,200,rows);return true;
  }
  const match=p.match(/^\/api\/admin\/reporting-assignments\/(\d+)$/);
  if(match&&m==='POST'){
   check(u.role==='ADMIN','Administrator required',403);
   const target=await one('SELECT id,role,team_id FROM users WHERE id=?',Number(match[1]));check(target,'Account not found',404);
   const b=await input(req);
   await save(target.id,target.role,target.team_id,b.manager_id,b.tl_id,u);
   json(res,200,{ok:true});return true;
  }
  return false;
 }
 return {route,validate,save};
}
