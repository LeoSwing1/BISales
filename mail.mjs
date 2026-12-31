import {inboxService} from './inbox.mjs';
import {randomBytes,createHash} from 'node:crypto';
import {brevoConfigured,sendBrevo,brevoDelivery} from './brevo.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const now=()=>new Date().toISOString();
export const emailValid=e=>typeof e==='string'&&e.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function publicURL(env=process.env){const u=new URL(env.BI_PUBLIC_URL||'https://bi-sales.vercel.app');if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw new Error('BI_PUBLIC_URL must be an HTTPS origin');return u.origin}
export function brandedHTML(subject,message,link,internal=true){return `<div style="background:#eef2f8;padding:24px;font-family:Arial,sans-serif;color:#142b4d"><div style="max-width:600px;margin:auto;background:white;border-radius:12px;padding:28px"><div style="font-weight:bold;color:#2459df">BI SALES · BHARAT INFOTECHS</div><h1 style="font-size:22px">${esc(subject)}</h1><p style="line-height:1.6;white-space:pre-wrap">${esc(message)}</p>${link?`<p><a style="background:#2459df;color:white;padding:12px 18px;text-decoration:none;border-radius:6px" href="${esc(link)}">Open BI Sales</a></p>`:''}<hr style="border:0;border-top:1px solid #dce4ef"><small>${internal?'Internal sales workspace · Do not forward account access links. Contact your administrator if unexpected.':'Bharat Infotechs · Customer communications'}</small></div></div>`}
export function mailService({q,one,run,tx},env=process.env,transport=fetch){
 const inbox=inboxService({run});
 async function queue(userId,kind,key,subject,message,context={}){if(!userId)return null;await inbox.send(userId,kind,key,subject);const u=await one('SELECT id,email,active FROM users WHERE id=?',userId);if(!u?.active||!emailValid(u.email))return null;const id=hash(kind+':'+userId+':'+key);await run('INSERT INTO email_outbox(id,user_id,recipient,kind,subject,message,created_at,updated_at,context) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',id,userId,u.email,kind,subject,message,now(),now(),JSON.stringify(context));return id}
 async function limit(key,max,ms){const t=Date.now();return tx(async()=>{const k=hash(key),r=await one('SELECT attempts,until_ms FROM auth_limits WHERE key=?',k);if(r&&r.until_ms>t){if(r.attempts>=max)return false;await run('UPDATE auth_limits SET attempts=attempts+1 WHERE key=?',k)}else await run('INSERT INTO auth_limits(key,attempts,until_ms) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET attempts=excluded.attempts,until_ms=excluded.until_ms',k,1,t+ms);return true})}
 async function deliver(id){if(!id||!brevoConfigured(env))return false;const job=await tx(async()=>{const j=await one("SELECT * FROM email_outbox WHERE id=? AND status='QUEUED'",id);if(!j)return null;const u=await one('SELECT id,email,active FROM users WHERE id=?',j.user_id);if(!u?.active||u.email!==j.recipient){await run("UPDATE email_outbox SET status='CANCELLED',updated_at=?,error='Account or email changed' WHERE id=?",now(),id);return null}const c=JSON.parse(j.context);if(j.kind==='FOLLOW_UP'&&!await one("SELECT id FROM leads WHERE id=? AND owner_id=? AND follow_up=? AND dnc=0 AND status NOT IN ('SALE','LOST','DNC')",c.lead_id,j.user_id,c.due_at)){await run("UPDATE email_outbox SET status='CANCELLED',updated_at=?,error='Follow-up changed' WHERE id=?",now(),id);return null}const w=await run("UPDATE email_outbox SET status='SENDING',updated_at=? WHERE id=? AND status='QUEUED'",now(),id);return w.changes?j:null});if(!job)return false;
 let link;try{link=publicURL(env);if(['RESET','WELCOME'].includes(job.kind)){const raw=randomBytes(32).toString('hex');const expires=Date.now()+(job.kind==='WELCOME'?86400000:1800000);await tx(async()=>{await run('DELETE FROM password_tokens WHERE user_id=? AND used_at IS NULL AND purpose=?',job.user_id,job.kind);await run('INSERT INTO password_tokens(token_hash,user_id,email,purpose,expires) VALUES(?,?,?,?,?)',hash(raw),job.user_id,job.recipient,job.kind,expires)});link+='/#reset='+raw}const expiry=job.kind==='RESET'?'This link expires in 30 minutes.':job.kind==='WELCOME'?'Set your own password within 24 hours.':'';const message=job.message+'\n\n'+expiry+'\n'+link;const ref=await sendBrevo({recipient:job.recipient,subject:job.subject,message,html:brandedHTML(job.subject,job.message+(expiry?'\n\n'+expiry:''),link)},env,transport);await run("UPDATE email_outbox SET status='ACCEPTED',provider_id=?,updated_at=? WHERE id=?",ref,now(),id);return true}catch(e){await run('UPDATE email_outbox SET status=?,error=?,updated_at=? WHERE id=?',e.definite?'FAILED':'UNCERTAIN',e.definite?'Provider rejected request':'Delivery could not be confirmed; review provider logs',now(),id);return false}}
 async function drain(max=4,budgetMs=40000){
  if(!brevoConfigured(env))return {configured:false,processed:0,accepted:0};
  await run("UPDATE email_outbox SET status='UNCERTAIN',error='Interrupted send; review provider logs',updated_at=? WHERE status='SENDING' AND updated_at<?",now(),new Date(Date.now()-900000).toISOString());
  const deadline=Date.now()+budgetMs;let processed=0,accepted=0;
  // Fetch a bounded batch each time. Claims in deliver prevent concurrent sends.
  while(processed<max&&Date.now()+10000<deadline){
   const rows=await q("SELECT id FROM email_outbox WHERE status='QUEUED' ORDER BY CASE WHEN kind IN ('RESET','WELCOME') THEN 0 ELSE 1 END,created_at LIMIT ?",Math.min(3,max-processed));
   if(!rows.length)break;
   const results=await Promise.all(rows.map(r=>deliver(r.id)));
   processed+=rows.length;accepted+=results.filter(Boolean).length;
  }
  return {configured:true,processed,accepted};
 }
 // Check only previously accepted messages with a stored provider reference.
 // A lookup never sends or resends a message.
 async function syncDelivery(max=3){
  if(!brevoConfigured(env))return {configured:false,checked:0,delivered:0};
  const rows=await q("SELECT id,provider_id,recipient FROM email_outbox WHERE status IN ('ACCEPTED','DEFERRED') AND provider_id<>'' AND created_at>=? AND updated_at<=? ORDER BY updated_at LIMIT ?",new Date(Date.now()-90*86400000).toISOString(),new Date(Date.now()-3600000).toISOString(),max);
  let checked=0,delivered=0;
  await Promise.all(rows.map(async row=>{
   let status=null,error='';
   try{status=await brevoDelivery(row.provider_id,row.recipient,env,transport)}catch{error='Provider status lookup failed'}
   await run("UPDATE email_outbox SET status=COALESCE(?,status),error=?,updated_at=? WHERE id=? AND status IN ('ACCEPTED','DEFERRED')",status,error,now(),row.id);
   checked++;if(status==='DELIVERED')delivered++;
  }));
  return {configured:true,checked,delivered};
 }

 async function consume(token,passwordHash){return tx(async()=>{const t=await one('SELECT * FROM password_tokens WHERE token_hash=? AND used_at IS NULL AND expires>?',hash(token),Date.now());if(!t)return null;const u=await one('SELECT id,email,active FROM users WHERE id=?',t.user_id);if(!u?.active||u.email!==t.email)return null;const w=await run('UPDATE password_tokens SET used_at=? WHERE token_hash=? AND used_at IS NULL',now(),hash(token));if(!w.changes)return null;await run('UPDATE users SET pass=? WHERE id=?',passwordHash,u.id);await run('DELETE FROM sessions WHERE user_id=?',u.id);await run('DELETE FROM push_subscriptions WHERE user_id=?',u.id);await run('DELETE FROM password_tokens WHERE user_id=? AND used_at IS NULL',u.id);await run("UPDATE email_outbox SET status='CANCELLED',updated_at=? WHERE user_id=? AND kind IN ('RESET','WELCOME') AND status='QUEUED'",now(),u.id);await queue(u.id,t.purpose==='WELCOME'?'ACTIVATION':'SECURITY',hash(token),'Account password updated','Your BI Sales password was set successfully. If you did not request this, contact your administrator.');return u.id})}
 return {queue,limit,deliver,drain,consume,syncDelivery};
}
