// Reporting choices are requests until an administrator approves them.
export function reportingLines({q,one,run,tx,check,num,now,event,input,json}){
 async function route(req,res,u,p,m){
  if(p==='/api/reporting-line'&&m==='GET'){
   const managers=await q("SELECT id,name,team_id FROM users WHERE active=1 AND role IN ('MANAGER','TL') AND team_id IS NOT NULL ORDER BY name");
   const visible=u.role==='ADMIN'?managers:managers.filter(m=>m.team_id===u.team_id);
   const own=await one('SELECT * FROM reporting_lines WHERE employee_id=?',u.id);
   const pending=u.role==='ADMIN'?await q("SELECT r.*,e.name employee_name,m.name manager_name FROM reporting_lines r JOIN users e ON e.id=r.employee_id JOIN users m ON m.id=r.manager_id WHERE r.status='PENDING' ORDER BY r.updated_at DESC"):[];
   return json(res,200,{managers:visible,own:own||null,pending}),true;
  }
  if(p==='/api/reporting-line'&&m==='POST'){
   check(u.role==='ASSOCIATE','Employee account required',403);
   const b=await input(req),manager=await one("SELECT id,team_id FROM users WHERE id=? AND active=1 AND role IN ('MANAGER','TL')",num(b.manager_id));
   check(manager&&manager.team_id===u.team_id,'Choose an active reporting manager');
   await tx(async()=>{
    const old=await one('SELECT * FROM reporting_lines WHERE employee_id=?',u.id);
    check(!old||old.status!=='APPROVED','Request changes through your administrator',409);
    await run("INSERT INTO reporting_lines(employee_id,manager_id,status,updated_at) VALUES(?,?,'PENDING',?) ON CONFLICT(employee_id) DO UPDATE SET manager_id=excluded.manager_id,status='PENDING',updated_at=excluded.updated_at",u.id,manager.id,now());
    await event(u,'REPORTING_LINE_REQUESTED',null,null,{target_user_id:u.id,manager_id:manager.id});
   });return json(res,200,{ok:true}),true;
  }
  if(p==='/api/reporting-line/review'&&m==='POST'){
   check(u.role==='ADMIN','Administrator required',403);
   const b=await input(req),id=num(b.employee_id);check(typeof b.approve==='boolean','Review decision required');
   await tx(async()=>{
    const r=await one("SELECT r.*,m.team_id manager_team FROM reporting_lines r JOIN users m ON m.id=r.manager_id WHERE r.employee_id=? AND r.status='PENDING' AND m.active=1 AND m.role IN ('MANAGER','TL')",id);
    check(r&&r.manager_team!=null,'Pending request or active manager not found',404);
    if(b.approve)await run('UPDATE users SET team_id=? WHERE id=?',r.manager_team,id);
    await run('UPDATE reporting_lines SET status=?,reviewed_by=?,updated_at=? WHERE employee_id=?',b.approve?'APPROVED':'REJECTED',u.id,now(),id);
    await event(u,'REPORTING_LINE_REVIEWED',null,null,{target_user_id:id,manager_id:r.manager_id,approved:b.approve});
   });return json(res,200,{ok:true}),true;
  }
  return false;
 }
 return {route};
}
