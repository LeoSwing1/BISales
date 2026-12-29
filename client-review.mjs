import {createHash} from 'node:crypto';

// Review decisions are appended to the existing event history. A revision binds
// each decision to the exact stored client details and conversation notes.
export function clientReviews({q,one,run,tx,now,check,str,num,high,scope,getLead,event,input,json}){
 async function snapshot(lead){
  const calls=await q('SELECT id,phase,outcome,classification,customer_voice,associate_voice,remarks,tags,follow_up,record_consent,recording_name FROM calls WHERE lead_id=? ORDER BY id',lead.id);
  const procurement=await one('SELECT source_ref,verification,decision_maker,contact_basis,services,notes FROM procurement WHERE lead_id=?',lead.id);
  const notes=await q("SELECT id,detail FROM events WHERE lead_id=? AND action='CUSTOMER_ENTRY_SAVED' ORDER BY id",lead.id);
  const messages=await q('SELECT id,channel,message,recipient,status,reference FROM communications WHERE lead_id=? ORDER BY id',lead.id);
  const fields=['business','contact','phone','email','city','industry','source','website','requirement','budget','tags','status','dnc','follow_up'];
  return createHash('sha256').update(JSON.stringify([fields.map(k=>lead[k]),calls,procurement||null,notes,messages])).digest('hex');
 }
 async function state(lead){
  const revision=await snapshot(lead);
  const last=await one("SELECT e.detail,e.created_at,u.name reviewer FROM events e LEFT JOIN users u ON u.id=e.actor_id WHERE e.lead_id=? AND e.action='CLIENT_DATA_REVIEWED' ORDER BY e.id DESC LIMIT 1",lead.id);
  let detail={};try{detail=JSON.parse(last?.detail||'{}')}catch{}
  const current=detail.revision===revision;
  return {revision,status:current?detail.decision:'PENDING',reviewed_at:current?last.created_at:null,reviewer:current?last.reviewer:null,reason:current?detail.reason:null};
 }
 async function route(req,res,u,p,m,url){
  if(p==='/api/client-reviews'&&m==='GET'){
   check(high(u),'Management approval required',403);
   const offset=Math.max(0,Math.min(1000000,Math.floor(Number(url.searchParams.get('offset'))||0)));
   const [where,args]=scope(u,'lead','l');const leads=await q('SELECT l.* FROM leads l WHERE '+where+' ORDER BY l.updated_at DESC,l.id DESC LIMIT 50 OFFSET ?',...args,offset);
   const rows=[];
   for(const l of leads){const r=await state(l);rows.push({id:l.id,business:l.business,updated_at:l.updated_at,status:r.status,reviewed_at:r.reviewed_at})}
   json(res,200,{rows,total:(await one('SELECT count(*) n FROM leads l WHERE '+where,...args)).n,offset});return true;
  }
  const match=p.match(/^\/api\/client-reviews\/(\d+)$/);
  if(!match)return false;
  check(high(u),'Management approval required',403);
  const lead=await getLead(u,num(match[1]));
  if(m==='GET'){json(res,200,await state(lead));return true}
  if(m==='POST'){
   const b=await input(req),reason=str(b.reason,2000);
   check(['VERIFIED','CHANGES_REQUESTED'].includes(b.decision)&&reason,'Choose a decision and provide a review note');
   await tx(async()=>{
    const fresh=await getLead(u,lead.id),review=await state(fresh);
    check(b.revision===review.revision,'Client data changed. Reload and review the latest version.',409);
    await event(u,'CLIENT_DATA_REVIEWED',lead.id,null,{decision:b.decision,reason,revision:review.revision});
    if(fresh.owner_id&&fresh.owner_id!==u.id)await run('INSERT INTO notifications(user_id,message,created_at) VALUES(?,?,?)',fresh.owner_id,'Client record review updated. Open the client record for details.',now());
   });
   json(res,200,{ok:true});return true;
  }
  return false;
 }
 return {state,route};
}
