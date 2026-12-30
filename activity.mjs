// Activity details remain private. The feed returns only allowlisted metadata.
const categories={
 access:['PROFILE_PREFERENCE_UPDATED','ONBOARDING_DISMISSED','LOGIN_SUCCESS','LOGIN_FAILED','LOGOUT_SUCCESS','PASSWORD_CHANGED','PASSWORD_RESET','ACCOUNT_CREATED','ACCOUNT_UPDATED','ACCOUNT_INVITATION_REQUESTED','TEAM_CREATED','REPORTING_LINE_REQUESTED','REPORTING_LINE_REVIEWED','TEAM_MESSAGE_POSTED'],
 customers:['LEAD_CREATED','LEAD_UPDATED','CUSTOMER_ENTRY_SAVED','CLIENT_DATA_BEFORE_EDIT','CLIENT_DATA_REVIEWED','CLIENT_RECORD_VIEWED','BULK_ASSIGNED','PROCUREMENT_CAPTURED','PROCUREMENT_REVIEWED','LEAD_HANDOFF_REQUESTED','LEAD_HANDOFF_DECIDED'],
 conversations:['CALL_STARTED','CALL_DISPOSITION','RECORDING_UPLOADED','RECORDING_ACCESSED','PROVIDER_RECORDING_IMPORTED','TRANSCRIPTION_REQUESTED','AI_INSIGHT_REVIEWED','SPEAKER_REVIEWED'],
 quality:['SCORE_REVIEW_REQUESTED','SCORE_REVIEW_DECIDED','CALL_AUDITED','AUDIT_ASSIGNED','COACHING_ASSIGNED','COACHING_ACK','COACHING_CLOSE'],
 productivity:['DAILY_TARGET_UPDATED','MONTHLY_TARGET_UPDATED','AVAILABILITY_CHANGED','DAILY_SUBMITTED','INCENTIVE_APPROVED','WORKDAY_EXCEPTION_UPDATED','INCOMPLETE_CALL_ALERT','TARGET_REVIEWED','TARGET_ESCALATED'],
 revenue:['SALE_VALUE_APPROVED','CLIENT_PAYMENT_RECORDED','PROJECT_HANDOVER_UPDATED','COMMISSION_PAID'],
 communication:['COMMUNICATION_LOGGED','EMAIL_SEND_REQUESTED','EMAIL_ACCEPTED','EMAIL_SEND_NOT_CONFIRMED','EMAIL_DELIVERY_STATUS'],
 administration:['TAG_CATALOG_UPDATED','CAMPAIGN_CREATED','CAMPAIGN_UPDATED','CAMPAIGN_ASSIGNMENT'],
 navigation:['WORKSPACE_PAGE_OPENED']
};
const knownPages=new Set(['dashboard','workspace','entry','datasheet','teamspace','profile','workday','productivity','command','auditassign','workrules','tagcatalog','revenue','leads','procurement','campaigns','pipeline','calls','reminders','reports','coaching','commissions','allocation','audits','floor','team','email','integrations','notifications','loginactivity','settings','clientreviews','activity','scores','importsheet','handoffs','tools','lead-detail','lead-tags','call-detail','productivity-detail','target-reviews','user-profile']);
const parse=s=>{try{return JSON.parse(s||'{}')}catch{return {}}};
export function activityAudit({q,one,run,check,num,now,databaseMode,event}){
 // Called by the central event writer. Capture the subject's team at write time
 // so later transfers never grant access to another team's historical records.
 async function stamp(actor,lead,call,detail={}){
  const user=await one('SELECT id,team_id FROM users WHERE id=?',actor.id);
  let team,subject=detail.target_user_id??detail.agent_id??null;
  if(call){const c=await one('SELECT team_id,agent_id FROM calls WHERE id=?',call);if(c){team=c.team_id;subject??=c.agent_id}}
  if(lead&&!call){const l=await one('SELECT team_id,owner_id FROM leads WHERE id=?',lead);if(l){team=l.team_id;subject??=l.owner_id}}
  if(subject&&!lead&&!call){const s=await one('SELECT team_id FROM users WHERE id=?',subject);if(s)team=s.team_id}
  if(team===undefined)team=detail.team_id??user?.team_id??null;
  return {...detail,_audit:{team_id:team,subject_user_id:subject}};
 }
 // Existing events without a team snapshot are visible to admins and their
 // own actor only. No historical team membership is inferred.
 const teamExpr=databaseMode==='postgres'?"(e.detail::jsonb #>> '{_audit,team_id}')":"CAST(json_extract(e.detail,'$._audit.team_id') AS TEXT)";
 const subjectExpr=databaseMode==='postgres'?"(e.detail::jsonb #>> '{_audit,subject_user_id}')":"CAST(json_extract(e.detail,'$._audit.subject_user_id') AS TEXT)";
 async function route(req,res,u,p,m,url,{json}){
  if(['/api/activity','/api/activity/sessions'].includes(p))check(u.role!=='ASSOCIATE','Activity history is available to authorized supervisors only',403);
  if(p==='/api/activity/sessions'&&m==='GET'){
   const args=[],scope=u.role==='ADMIN'?'1=1':['MANAGER','TL'].includes(u.role)&&u.team_id!=null?'(u.team_id=? OR u.id=?)':'u.id=?';
   if(scope.includes('u.team_id=?'))args.push(u.team_id,u.id);else if(scope==='u.id=?')args.push(u.id);
   const ref=databaseMode==='postgres'?"(e.detail::jsonb ->> 'session_ref')":"json_extract(e.detail,'$.session_ref')";
   const rows=await q('SELECT u.id,u.name,u.username,u.role,u.team_id,w.started_at,w.last_seen_at,e.detail FROM work_sessions w JOIN sessions s ON s.token=w.session_hash AND s.user_id=w.user_id JOIN users u ON u.id=w.user_id LEFT JOIN events e ON e.actor_id=u.id AND e.action=\'LOGIN_SUCCESS\' AND '+ref+'=substr(w.session_hash,1,16) WHERE u.active=1 AND w.ended_at IS NULL AND s.expires>? AND w.last_seen_at>=? AND '+scope+' ORDER BY w.last_seen_at DESC LIMIT 200',Date.now(),new Date(Date.now()-120000).toISOString(),...args);
   const sessions=rows.map(({detail,...r})=>{const d=parse(detail);return {...r,device:d.device||'Unavailable',browser:d.browser||'Unavailable',os:d.os||'Unavailable',location:d.location||'Unavailable'}});
   json(res,200,{rows:sessions,as_of:now(),scope:u.role==='ADMIN'?'All teams':['MANAGER','TL'].includes(u.role)&&u.team_id!=null?'Your team and you':'Your account'});return true;
  }
  if(p!=='/api/activity'||m!=='GET')return false;
  const params=url.searchParams,clauses=[],args=[];
  const add=(sql,...v)=>{clauses.push(sql);args.push(...v)};
  if(u.role!=='ADMIN'){
   if(['MANAGER','TL'].includes(u.role)&&u.team_id!=null)
    add('(e.actor_id=? OR '+teamExpr+'=?)',u.id,String(u.team_id));
   else if(u.role==='AUDITOR'&&u.team_id!=null){
    const quality=categories.quality;
    add('(e.actor_id=? OR ('+teamExpr+'=? AND e.action IN ('+quality.map(()=>'?').join(',')+')))',u.id,String(u.team_id),...quality);
   }else add('(e.actor_id=? OR '+subjectExpr+'=?)',u.id,String(u.id));
  }
  if(params.has('team')){
   check(u.role==='ADMIN','Only administrators can filter other teams',403);
   const id=num(params.get('team'));check(id,'Invalid team');add(teamExpr+'=?',String(id));
  }
  if(params.has('actor')){const id=num(params.get('actor'));check(id,'Invalid actor');add('e.actor_id=?',id)}
  if(params.has('category')){const category=params.get('category');check(Object.hasOwn(categories,category),'Invalid category');const actions=categories[category];add('e.action IN ('+actions.map(()=>'?').join(',')+')',...actions)}
  if(params.has('search')){const search=String(params.get('search')).trim().slice(0,80).replace(/[%_]/g,'');check(search,'Invalid search');add('(LOWER(u.name) LIKE ? OR LOWER(u.username) LIKE ?)', '%'+search.toLowerCase()+'%', '%'+search.toLowerCase()+'%')}
  if(params.has('before')){const id=num(params.get('before'));check(id,'Invalid cursor');add('e.id<?',id)}
  if(params.has('day')){
   const day=params.get('day');check(/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'))&&new Date(day+'T00:00:00Z').toISOString().slice(0,10)===day,'Invalid date');
   const from=new Date(day+'T00:00:00+05:30').toISOString(),to=new Date(Date.parse(from)+86400000).toISOString();add('e.created_at>=? AND e.created_at<?',from,to);
  }
  const rows=await q('SELECT e.id,e.actor_id,e.lead_id,e.call_id,e.action,e.detail,e.created_at,u.name,u.username,u.role FROM events e LEFT JOIN users u ON u.id=e.actor_id'+(clauses.length?' WHERE '+clauses.join(' AND '):'')+' ORDER BY e.id DESC LIMIT 51',...args);
  const page=rows.slice(0,50);
  const ids=[...new Set(page.map(r=>parse(r.detail)._audit?.subject_user_id).filter(Number.isInteger))];
  const teamIds=[...new Set(page.map(r=>parse(r.detail)._audit?.team_id).filter(Number.isInteger))];
  const subjects=ids.length?await q('SELECT id,name FROM users WHERE id IN ('+ids.map(()=>'?').join(',')+')',...ids):[];
  const teams=teamIds.length?await q('SELECT id,name FROM teams WHERE id IN ('+teamIds.map(()=>'?').join(',')+')',...teamIds):[];
  const result=page.map(r=>{
   const d=parse(r.detail),a=d._audit||{};
   // Never expose raw event details, which may contain notes, credentials or device data.
   const safe={};for(const k of ['status','decision','day','classification','outcome','page','role'])if(typeof d[k]==='string')safe[k]=d[k].slice(0,80);
   if(Array.isArray(d.fields))safe.fields=d.fields.filter(v=>typeof v==='string'&&/^[a-z_]{1,40}$/.test(v));
   for(const k of ['campaign_id','sale_id','communication_id','auditor_id','target'])if(Number.isSafeInteger(d[k]))safe[k]=d[k];
   return {id:r.id,actor_id:r.actor_id,name:r.name,username:r.username,role:r.role,lead_id:r.lead_id,call_id:r.call_id,action:r.action,created_at:r.created_at,team_id:a.team_id??null,subject_user_id:a.subject_user_id??null,subject_name:subjects.find(s=>s.id===a.subject_user_id)?.name??null,team_name:teams.find(t=>t.id===a.team_id)?.name??null,details:safe,legacy:!d._audit};
  });
  json(res,200,{rows:result,next:rows.length>50?result.at(-1).id:null,scope:u.role==='ADMIN'?'All teams':['MANAGER','TL'].includes(u.role)&&u.team_id!=null?'Your team and your actions':u.role==='AUDITOR'?'Your actions and team quality reviews':'Your activity and assigned actions',categories:Object.keys(categories)});return true;
 }
 async function visit(u,b){
  check(knownPages.has(b.page),'Invalid section');
  const last=await one("SELECT detail FROM events WHERE actor_id=? AND action='WORKSPACE_PAGE_OPENED' AND created_at>=? ORDER BY id DESC LIMIT 1",u.id,new Date(Date.now()-60000).toISOString());
  if(parse(last?.detail).page!==b.page)await event(u,'WORKSPACE_PAGE_OPENED',null,null,{page:b.page});
  return {ok:true};
 }
 return {stamp,route,visit};
}
