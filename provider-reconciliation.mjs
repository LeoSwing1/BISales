// Reconcile uncertain click-to-call requests without placing a second call.
const terminal=new Set(['completed','failed','busy','no-answer','canceled','cancelled']);
export function providerPhone(value){
 let s=String(value??'').replace(/[\s()-]/g,'');
 if(/^\d{10}$/.test(s))s='+91'+s;
 else if(/^91\d{10}$/.test(s))s='+'+s;
 return /^\+[1-9]\d{7,14}$/.test(s)?s:null;
}
export function verifyProviderCall(record,{sid,agentPhone,customerPhone,accountSid,startedAt}){
 if(!record||String(record.Sid)!==sid||record.AccountSid&&String(record.AccountSid)!==accountSid)return false;
 const created=Date.parse(record.DateCreated||''),started=Date.parse(startedAt||'');
 if(!Number.isFinite(created)||!Number.isFinite(started)||created<started-120000||created>started+900000)return false;
 const from=providerPhone(record.From),to=providerPhone(record.To),agent=providerPhone(agentPhone),customer=providerPhone(customerPhone);
 return !!(from&&to&&agent&&customer&&from===agent&&to===customer);
}
export function reconciliationRoute({one,run,tx,now,check,str,getCall,event,input,json,exotel,exotelEnabled}){
 return async(req,res,u,p,m)=>{
  const match=p.match(/^\/api\/calls\/(\d+)\/reconcile$/);
  if(!match||m!=='POST')return false;
  check(['ADMIN','MANAGER','TL'].includes(u.role),'Supervisor required',403);
  const c=await getCall(u,+match[1]);check(c.mode==='EXOTEL'&&!c.provider_sid&&c.provider_status==='unknown','Only uncertain calls can be reconciled',409);
  check(exotelEnabled(),'Exotel not configured',503);
  const b=await input(req),sid=str(b.sid,128);
  check(/^[A-Za-z0-9_-]{8,128}$/.test(sid)&&b.confirmed===true,'Enter the provider SID and confirm dashboard review');
  const parties=await one('SELECT u.phone agent_phone,l.phone customer_phone FROM calls c JOIN users u ON u.id=c.agent_id JOIN leads l ON l.id=c.lead_id WHERE c.id=?',c.id);
  const record=await exotel(encodeURIComponent(sid)+'.json?details=true');
  check(verifyProviderCall(record,{sid,agentPhone:parties?.agent_phone,customerPhone:parties?.customer_phone,accountSid:process.env.EXOTEL_SID,startedAt:c.started_at}),'Provider identity or phone numbers could not be matched; review the provider dashboard',409);
  const status=String(record.Status||'unknown').toLowerCase().slice(0,50);
  await tx(async()=>{
   const fresh=await getCall(u,c.id);check(!fresh.provider_sid&&fresh.provider_status==='unknown','Call was already reconciled',409);
   check(!await one('SELECT id FROM calls WHERE provider_sid=?',sid),'Provider SID is already linked',409);
   await run('UPDATE calls SET provider_sid=?,provider_status=? WHERE id=?',sid,status,c.id);
   await run('INSERT INTO provider_sync(call_id,next_at,done,error) VALUES(?,?,0,?) ON CONFLICT(call_id) DO UPDATE SET next_at=excluded.next_at,done=0,error=excluded.error',c.id,now(),'');
   await event(u,'PROVIDER_CALL_RECONCILED',c.lead_id,c.id,{status});
  });
  json(res,200,{ok:true,status,terminal:terminal.has(status)});return true;
 };
}
