// In-app delivery is independent of email and Web Push configuration.
const kinds=new Set(['ALLOCATION','AUDIT','COACHING','SALE','PAYOUT','COMMISSION','FOLLOW_UP','PRODUCTIVITY_SUMMARY','PRODUCTIVITY_REVIEW','DAILY_SUBMISSION','INCENTIVE','WORK_REPLY','TEST']);
export function inboxService({run},now=()=>new Date().toISOString()){
 async function send(userId,kind,key,subject){
  if(!userId||!kinds.has(kind)||key==null)return false;
  const source=[kind,userId,String(key)].join(':');
  // Only active accounts receive alerts. A unique key protects concurrent retries.
  const result=await run('INSERT INTO notifications(user_id,message,created_at,source_key,kind) SELECT id,?,?,?,? FROM users WHERE id=? AND active=1 ON CONFLICT(source_key) DO NOTHING',
   String(subject).slice(0,180)+' · Open BI Sales for details.',now(),source,kind,userId);
  return !!result.changes;
 }
 return {send};
}
