export function teamMessages({q,one,run,tx,check,num,str,now,event,input,json}){
 return async function route(req,res,u,p,m,url){
  if(p!=='/api/team-messages')return false;
  const b=m==='POST'?await input(req):{};
  const team=u.role==='ADMIN'?num(b.team_id||url.searchParams.get('team_id')):u.team_id;
  check(team&&await one('SELECT id FROM teams WHERE id=?',team),'Choose an assigned team',403);
  if(m==='GET'){
   const rows=await q('SELECT m.id,m.actor_id,m.kind,m.body,m.created_at FROM team_messages m WHERE m.team_id=? ORDER BY m.id DESC LIMIT 100',team);
   return json(res,200,rows),true;
  }
  if(m==='POST'){
   check(u.role!=='AUDITOR','Read-only account',403);
   const body=str(b.body,2000),kind=b.kind||'MESSAGE';
   check(body&&['MESSAGE','NOTICE'].includes(kind),'Enter a message');
   check(kind!=='NOTICE'||['ADMIN','MANAGER','TL'].includes(u.role),'Only supervisors can post notices',403);
   await tx(async()=>{
    await run('INSERT INTO team_messages(team_id,actor_id,kind,body,created_at) VALUES(?,?,?,?,?)',team,u.id,kind,body,now());
    await event(u,'TEAM_MESSAGE_POSTED',null,null,{team_id:team,kind});
    if(kind==='NOTICE')for(const r of await q('SELECT id FROM users WHERE active=1 AND team_id=? AND id<>?',team,u.id))
     await run('INSERT INTO notifications(user_id,message,created_at) VALUES(?,?,?)',r.id,'New team notice. Open My team to read it.',now());
   });
   return json(res,201,{ok:true}),true;
  }
  return false;
 };
}
