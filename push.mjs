// Background Web Push is optional; payloads never include customer or employee data.
const allowedHosts=new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','notify.windows.com']);
export function validPushSubscription(s){
 try{const u=new URL(s.endpoint);const host=u.hostname;const allowed=allowedHosts.has(host)||host.endsWith('.notify.windows.com')||host.endsWith('.push.apple.com');const keys=s.keys||{};if(u.protocol!=='https:'||!allowed||u.username||u.password||u.port||u.hash||u.href.length>2048||!/^\/[A-Za-z0-9]/.test(u.pathname))return false;if(!/^[A-Za-z0-9_-]{87}$/.test(keys.p256dh||'')||!/^[A-Za-z0-9_-]{22}$/.test(keys.auth||''))return false;const p=Buffer.from(keys.p256dh,'base64url'),a=Buffer.from(keys.auth,'base64url');return p.length===65&&p[0]===4&&a.length===16}catch{return false}
}
export function pushConfig(env=process.env){const publicKey=env.BI_PUSH_PUBLIC_KEY||'',privateKey=env.BI_PUSH_PRIVATE_KEY||'',subject=env.BI_PUSH_SUBJECT||'mailto:infotechsbharat@gmail.com';if(!/^[A-Za-z0-9_-]{87}$/.test(publicKey)||!/^[A-Za-z0-9_-]{43}$/.test(privateKey)||!/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subject))return null;return {publicKey,privateKey,subject}}
// Retry transient failures at most three times for the same notification.
export function pushFailureState(statusCode,attempt){
 const permanent=Number.isInteger(statusCode)&&statusCode>=400&&statusCode<500&&statusCode!==429;
 return permanent||attempt>=3?'FAILED':'RETRY_'+attempt;
}
export function pushService({q,one,run,tx,now,check,input,json,hash},{loadWebPush=()=>import('web-push'),env=process.env}={}){
 const cfg=()=>pushConfig(env);
 async function drain(){
  if(!cfg())return {enabled:false,processed:0};
  let webpush;try{webpush=(await loadWebPush()).default}catch{return {enabled:false,processed:0,error:'Optional web-push dependency not installed'}}
  const c=cfg();webpush.setVapidDetails(c.subject,c.publicKey,c.privateKey);
  const cutoff=new Date(Date.now()-300000).toISOString();
  await run("UPDATE push_subscriptions SET last_result='FAILED',updated_at=? WHERE last_result='ATTEMPTING_3' AND updated_at<=?",now(),cutoff);
  const rows=await q(`SELECT p.endpoint,p.user_id,p.subscription,p.last_notification_id,p.last_result,p.updated_at,
   (SELECT max(n.id) FROM notifications n WHERE n.user_id=p.user_id AND n.seen=0) latest
   FROM push_subscriptions p JOIN users u ON u.id=p.user_id WHERE u.active=1 AND EXISTS(
    SELECT 1 FROM notifications n WHERE n.user_id=p.user_id AND n.seen=0 AND
    (n.id>p.last_notification_id OR (n.id=p.last_notification_id AND
    p.last_result IN ('RETRY_1','RETRY_2','ATTEMPTING_1','ATTEMPTING_2') AND p.updated_at<=?)))
   ORDER BY p.updated_at LIMIT 6`,cutoff);
  let processed=0;
  for(const row of rows){
   const fresh=Number(row.latest)>Number(row.last_notification_id);
   const attempt=fresh?1:row.last_result.endsWith('_2')?3:2;
   const claim=await run(`UPDATE push_subscriptions SET last_notification_id=?,last_result=?,updated_at=?
    WHERE endpoint=? AND user_id=? AND last_notification_id=? AND last_result=? AND updated_at=?`,
    row.latest,'ATTEMPTING_'+attempt,now(),row.endpoint,row.user_id,row.last_notification_id,row.last_result,row.updated_at);
   if(!claim.changes)continue;
   let result='ACCEPTED';
   try{
    const sub=JSON.parse(row.subscription);
    if(!validPushSubscription(sub)){result='FAILED';}
    else await webpush.sendNotification(sub,JSON.stringify({type:'alert'}),{TTL:3600,timeout:5000});
   }catch(e){
    if(e.statusCode===404||e.statusCode===410){
     await run('DELETE FROM push_subscriptions WHERE endpoint=? AND user_id=?',row.endpoint,row.user_id);continue;
    }
    result=pushFailureState(e.statusCode,attempt);
   }
   await run(`UPDATE push_subscriptions SET last_result=?,updated_at=?
    WHERE endpoint=? AND user_id=? AND last_notification_id=? AND last_result=?`,
    result,now(),row.endpoint,row.user_id,row.latest,'ATTEMPTING_'+attempt);
   processed++;
  }
  return {enabled:true,processed};
 }
 async function route(req,res,u,p,m){if(!p.startsWith('/api/push/'))return false;
 if(p==='/api/push/config'&&m==='GET'){const c=cfg();json(res,200,{enabled:!!c,publicKey:c?.publicKey||null});return true}
 if(p==='/api/push/subscribe'&&m==='POST'){check(cfg(),'Web Push is not configured',503);const b=await input(req);check(validPushSubscription(b),'Unsupported push subscription');const token=(req.headers.cookie||'').match(/(?:^|;\s*)bi_session=([a-f0-9]+)/)?.[1];check(token,'Session required',401);await tx(async()=>{const count=(await one('SELECT count(*) n FROM push_subscriptions WHERE user_id=?',u.id)).n;const old=await one('SELECT user_id FROM push_subscriptions WHERE endpoint=?',b.endpoint);check(count<8||old?.user_id===u.id,'Device subscription limit reached',429);const last=(await one('SELECT COALESCE(max(id),0) n FROM notifications WHERE user_id=?',u.id)).n;await run('INSERT INTO push_subscriptions(endpoint,user_id,session_hash,subscription,last_notification_id,last_result,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,session_hash=excluded.session_hash,subscription=excluded.subscription,last_notification_id=excluded.last_notification_id,last_result=excluded.last_result,updated_at=excluded.updated_at',b.endpoint,u.id,hash(token),JSON.stringify({endpoint:b.endpoint,keys:{p256dh:b.keys.p256dh,auth:b.keys.auth}}),last,'READY',now())});json(res,200,{ok:true});return true}
 if(p==='/api/push/unsubscribe'&&m==='POST'){const b=await input(req);check(typeof b.endpoint==='string'&&b.endpoint.length<=2048,'Invalid endpoint');await run('DELETE FROM push_subscriptions WHERE endpoint=? AND user_id=?',b.endpoint,u.id);json(res,200,{ok:true});return true}
 if(p==='/api/push/run'&&m==='POST'){check(u.role==='ADMIN','Admin only',403);json(res,200,await drain());return true}
 return false}
 return {route,drain};
}
