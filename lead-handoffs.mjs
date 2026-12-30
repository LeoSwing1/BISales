// Management handoffs use the existing server-side event log. Ownership stays
// with the employee until an authorized supervisor explicitly reassigns it.
export function leadHandoffs({q,one,run,tx,now,check,str,num,sameTeam,getLead,event,input,json,date}){
 const parse=s=>{try{return JSON.parse(s||'{}')}catch{return {}}};
 const isSupervisor=u=>['ADMIN','MANAGER','TL'].includes(u.role);
 async function targets(u){
  return (await q("SELECT id,name,role,team_id FROM users WHERE active=1 AND role IN ('ADMIN','MANAGER','TL') ORDER BY role,name"))
   .filter(t=>t.id!==u.id&&(t.role==='ADMIN'||sameTeam(u,t.team_id)));
 }
 async function requests(leadId){
  const rows=await q("SELECT e.id,e.actor_id,e.lead_id,e.detail,e.created_at,u.name sender,l.business FROM events e JOIN users u ON u.id=e.actor_id JOIN leads l ON l.id=e.lead_id WHERE e.action='LEAD_HANDOFF_REQUESTED' AND e.lead_id=? ORDER BY e.id DESC",leadId);
  const decisions=await q("SELECT detail FROM events WHERE action='LEAD_HANDOFF_DECIDED' AND lead_id=? ORDER BY id DESC",leadId);
  return rows.map(r=>{const d=parse(r.detail),decision=decisions.map(x=>parse(x.detail)).find(x=>x.request_id===r.id);return {id:r.id,actor_id:r.actor_id,lead_id:r.lead_id,sender:r.sender,target_id:d.target_id,reason:d.reason,priority:d.priority,created_at:r.created_at,business:r.business,status:decision?.decision||'PENDING',decision_note:decision?.note||''}});
 }
 // Route employee submissions to the reporting line set by the administrator.
 // A pending request for the same lead and reviewer is reused.
 async function forwardSubmission(u,leadId){
  if(u.role!=='ASSOCIATE')return;
  const line=await one("SELECT manager_id,tl_id FROM reporting_assignments WHERE employee_id=?",u.id);
  const ids=[...new Set([line?.manager_id,line?.tl_id].filter(Boolean))];
  let reviewers=[];
  for(const id of ids){const r=await one("SELECT id,role,team_id FROM users WHERE id=? AND active=1 AND role IN ('MANAGER','TL')",id);
   if(r&&sameTeam(u,r.team_id))reviewers.push(r);
  }
  if(!reviewers.length)reviewers=await q("SELECT id FROM users WHERE active=1 AND role='ADMIN'");
  const existing=await requests(leadId);
  for(const reviewer of reviewers){
   if(existing.some(r=>r.target_id===reviewer.id&&r.status==='PENDING'))continue;
   await event(u,'LEAD_HANDOFF_REQUESTED',leadId,null,{target_id:reviewer.id,reason:'Employee customer data submitted for review.',priority:'NORMAL'});
   await run('INSERT INTO notifications(user_id,message,created_at) VALUES(?,?,?)',reviewer.id,'An employee submitted customer data. Open Lead handoffs to review it.',now());
  }
 }
 async function route(req,res,u,p,m,url){
  if(p==='/api/lead-handoffs/targets'&&m==='GET'){
   check(u.role!=='AUDITOR','Read-only role',403);
   const lead=await getLead(u,num(url.searchParams.get('lead_id')));
   json(res,200,await targets(u));return true;
  }
  if(p==='/api/lead-handoffs'&&m==='POST'){
   check(u.role!=='AUDITOR','Read-only role',403);
   const b=await input(req),lead=await getLead(u,num(b.lead_id)),target=(await targets(u)).find(t=>t.id===num(b.target_id));
   check(target,'Choose an authorized supervisor',403);
   const reason=str(b.reason,2000);check(reason,'Provide a reason for the handoff');
   check(['NORMAL','HIGH','URGENT'].includes(b.priority),'Choose a valid priority');
   await tx(async()=>{
    const existing=await requests(lead.id);
    check(!existing.some(r=>r.target_id===target.id&&r.status==='PENDING'),'A request to this supervisor is already pending',409);
    await event(u,'LEAD_HANDOFF_REQUESTED',lead.id,null,{target_id:target.id,reason,priority:b.priority});
    await run('INSERT INTO notifications(user_id,message,created_at) VALUES(?,?,?)',target.id,'A lead was forwarded for your review. Open Lead handoffs.',now());
   });
   json(res,201,{ok:true});return true;
  }
  let match=p.match(/^\/api\/leads\/(\d+)\/handoffs$/);
  if(match&&m==='GET'){
   const lead=await getLead(u,num(match[1]));
   json(res,200,(await requests(lead.id)).filter(r=>u.role==='ADMIN'||r.target_id===u.id||r.actor_id===u.id));return true;
  }
  if(p==='/api/lead-handoffs'&&m==='GET'){
   check(isSupervisor(u),'Supervisor role required',403);
   // Fetch the visible request and decision histories in two queries, avoiding
   // one database round trip per lead on large imported sheets.
   const scope=u.role==='ADMIN'?'1=1':'l.team_id=?';
   const args=u.role==='ADMIN'?[]:[u.team_id??-1];
   const rows=await q(`SELECT e.id,e.actor_id,e.lead_id,e.detail,e.created_at,u.name sender,l.business
    FROM events e JOIN users u ON u.id=e.actor_id JOIN leads l ON l.id=e.lead_id
    WHERE e.action='LEAD_HANDOFF_REQUESTED' AND ${scope} ORDER BY e.id DESC`,...args);
   const decisions=await q(`SELECT e.detail FROM events e JOIN leads l ON l.id=e.lead_id
    WHERE e.action='LEAD_HANDOFF_DECIDED' AND ${scope} ORDER BY e.id DESC`,...args);
   const byRequest=new Map();
   for(const row of decisions){const d=parse(row.detail);if(!byRequest.has(d.request_id))byRequest.set(d.request_id,d)}
   const list=rows.map(r=>{
    const d=parse(r.detail),decision=byRequest.get(r.id);
    return {id:r.id,actor_id:r.actor_id,lead_id:r.lead_id,sender:r.sender,target_id:d.target_id,
     reason:d.reason,priority:d.priority,created_at:r.created_at,business:r.business,
     status:decision?.decision||'PENDING',decision_note:decision?.note||''};
   }).filter(r=>u.role==='ADMIN'||r.target_id===u.id);
   json(res,200,list.sort((a,b)=>b.id-a.id));return true;
  }
  match=p.match(/^\/api\/lead-handoffs\/(\d+)\/decision$/);
  if(match&&m==='POST'){
   check(isSupervisor(u),'Supervisor role required',403);
   const b=await input(req);check(['REVIEWED','RETURNED'].includes(b.decision)&&str(b.note,2000),'Choose a decision and provide a note');
   const source=await one("SELECT lead_id FROM events WHERE id=? AND action='LEAD_HANDOFF_REQUESTED'",num(match[1]));
   check(source,'Handoff not found',404);await getLead(u,source.lead_id);
   await tx(async()=>{
    const r=(await requests(source.lead_id)).find(x=>x.id===num(match[1]));
    check(r&&(r.target_id===u.id||u.role==='ADMIN'),'Only the selected supervisor or an administrator can decide',403);
    check(r.status==='PENDING','Handoff already reviewed',409);
    await event(u,'LEAD_HANDOFF_DECIDED',source.lead_id,null,{request_id:r.id,decision:b.decision,note:str(b.note,2000)});
    const sender=await one("SELECT actor_id FROM events WHERE id=?",r.id);
    await run('INSERT INTO notifications(user_id,message,created_at) VALUES(?,?,?)',sender.actor_id,'Your lead handoff was '+b.decision.toLowerCase()+'. Open the lead for details.',now());
   });
   json(res,200,{ok:true});return true;
  }
  return false;
 }
 return {route,forwardSubmission};
}
