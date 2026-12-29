import {randomBytes,createHash} from 'node:crypto';

// Persist only operational metadata. Never record request bodies, query
// strings, credentials, customer details or raw database error messages.
export function incidentService({one,run,q,now,check,input,json}){
 const fingerprint=(method,path,code)=>createHash('sha256').update([method,path,code,now().slice(0,10)].join('|')).digest('hex');
 async function record(req,error){
  const reference=randomBytes(6).toString('hex').toUpperCase();
  const path=new URL(req.url,'http://localhost').pathname.replace(/\/[0-9]+(?=\/|$)/g,'/:id').replace(/[a-f0-9]{24,}/gi,':id').slice(0,180);
  const code=typeof error?.code==='string'&&/^[A-Z0-9_]{1,32}$/.test(error.code)?error.code:'SERVER_ERROR';
  const at=now(),key=fingerprint(req.method,path,code);
  try{
   const row=await one(`INSERT INTO system_incidents(reference,fingerprint,method,path,code,first_seen,last_seen,occurrences)
    VALUES(?,?,?,?,?,?,?,1) ON CONFLICT(fingerprint) DO UPDATE SET
    last_seen=excluded.last_seen,occurrences=system_incidents.occurrences+1,acknowledged_at=NULL,acknowledged_by=NULL
    RETURNING reference,occurrences`,reference,key,req.method,path,code,at,at);
   if(Number(row.occurrences)===1){
    try{await run("INSERT INTO notifications(user_id,message,created_at) SELECT id,?,? FROM users WHERE role='ADMIN' AND active=1",`System incident ${row.reference} · Review Settings → System incidents.`,at)}catch{}
   }
   console.error('BI incident:',row.reference,req.method,path,code);
   return row.reference;
  }catch{
   console.error('BI incident (storage unavailable):',reference,req.method,path,code);
   return reference;
  }
 }
 async function route(req,res,u,p,m){
  if(!p.startsWith('/api/system-incidents'))return false;
  check(u.role==='ADMIN','Admin only',403);
  if(p==='/api/system-incidents'&&m==='GET'){
   return json(res,200,await q('SELECT reference,method,path,code,first_seen,last_seen,occurrences,acknowledged_at FROM system_incidents ORDER BY last_seen DESC LIMIT 100')),true;
  }
  const match=p.match(/^\/api\/system-incidents\/([A-F0-9]{12})\/acknowledge$/);
  if(match&&m==='POST'){
   await input(req);
   await run('UPDATE system_incidents SET acknowledged_at=?,acknowledged_by=? WHERE reference=?',now(),u.id,match[1]);
   return json(res,200,{ok:true}),true;
  }
  return false;
 }
 return {record,route};
}
