import {inboxService} from './inbox.mjs';
import {parseDelimited,workbookRows,readWorkbookZip} from './contact-import.mjs';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
export async function workFile(name,data){
 if(typeof data!=='string'||data.length>2796210||!/^[A-Za-z0-9+/]*={0,2}$/.test(data))fail('Invalid attachment');
 const buf=Buffer.from(data,'base64');if(!buf.length||buf.length>2*1024*1024)fail('Attachment must be at most 2 MB');
 const ext=String(name).toLowerCase().split('.').at(-1);let preview='';
 try{
  if(['csv','tsv','txt'].includes(ext))preview=parseDelimited(buf.toString('utf8')).slice(0,100).map(r=>r.slice(0,30).join(' | ')).join('\n');
  else if(ext==='xlsx')preview=(await workbookRows(buf)).slice(0,100).map(r=>r.slice(0,30).join(' | ')).join('\n');
  else if(ext==='docx'){
   const xml=readWorkbookZip(buf)['word/document.xml'];if(!xml||/<!DOCTYPE|<!ENTITY/i.test(xml))fail('Invalid Word document');
   const {SaxesParser}=await import('saxes');const parser=new SaxesParser();let inText=false;
   parser.on('opentag',t=>{if(t.name==='w:t')inText=true});
   parser.on('text',t=>{if(inText)preview+=t});
   parser.on('closetag',t=>{if(t.name==='w:t')inText=false;if(t.name==='w:p')preview+='\n'});
   parser.write(xml).close();
  }else if(ext==='pdf'){
   if(buf.subarray(0,5).toString()!=='%PDF-')fail('Invalid PDF');
   await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
   const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs');
   const doc=await pdf.getDocument({data:new Uint8Array(buf),isEvalSupported:false,disableFontFace:true}).promise;
   try{if(doc.numPages>20)fail('Maximum 20 PDF pages');for(let i=1;i<=doc.numPages;i++){const c=await (await doc.getPage(i)).getTextContent();preview+=c.items.map(x=>x.str||'').join(' ')+'\n'}}finally{await doc.destroy()}
  }else if(ext==='doc'){
   if(buf.subarray(0,8).toString('hex')!=='d0cf11e0a1b11ae1')fail('Invalid Word document');
   preview='Preview unavailable for legacy Word files. Download to view.';
  }else fail('Use XLSX, CSV, PDF, DOCX, DOC or TXT');
 }catch(e){if(e.status)throw e;fail('Could not read the attachment')}
 return {name:String(name).split(/[\\/]/).at(-1).replace(/[\x00-\x1f]/g,'').slice(0,160),data,preview:preview.slice(0,16000)||'No text found. Download to view.'};
}

export function workBoard({q,one,run,tx,check,num,str,now,event,input,json}){
 const inbox=inboxService({run},now);
 const supervisor=u=>['ADMIN','MANAGER','TL'].includes(u.role);
 function allowed(u,r){return u.role==='ADMIN'||(u.team_id!=null&&u.team_id===r.team_id&&(r.audience==='TEAM'||r.audience==='PERSONAL'&&(r.recipient_id===u.id||r.author_id===u.id||supervisor(u))||r.audience==='SUPERVISORS'&&supervisor(u)))}
 async function item(u,id){const r=await one('SELECT * FROM team_work_items WHERE id=?',id);check(r&&allowed(u,r),'Assignment not found',404);return r}
 async function route(req,res,u,p,m,url){
  if(!p.startsWith('/api/work-board'))return false;
  if(p==='/api/work-board'&&m==='GET'){
   const team=u.role==='ADMIN'?num(url.searchParams.get('team_id')):u.team_id;
   check(team,'Select a team');
   const all=await q(`SELECT id,team_id,author_id,audience,recipient_id,body,tags,due_at,created_at,file_name,preview,
    CASE WHEN EXISTS(SELECT 1 FROM team_work_completions c WHERE c.item_id=w.id AND c.user_id=?) THEN 1 ELSE 0 END done
    FROM team_work_items w WHERE team_id=? AND (?=1 OR audience='TEAM' OR
     (audience='PERSONAL' AND (recipient_id=? OR author_id=? OR ?=1)) OR (audience='SUPERVISORS' AND ?=1))
    ORDER BY id DESC LIMIT 100`,u.id,team,u.role==='ADMIN'?1:0,u.id,u.id,supervisor(u)?1:0,supervisor(u)?1:0);
   const replies=all.length?await q('SELECT id,item_id,user_id,body,created_at FROM team_work_replies WHERE item_id IN ('+all.map(()=>'?').join(',')+') ORDER BY id LIMIT 5000',...all.map(r=>r.id)):[];
   const rows=all.filter(r=>allowed(u,r)).map(r=>({...r,done:!!r.done,replies:replies.filter(x=>x.item_id===r.id).slice(-100)}));
   json(res,200,rows);return true;
  }
  if(p==='/api/work-board'&&m==='POST'){
   check(supervisor(u),'Supervisor required',403);const b=await input(req,3*1024*1024);
   const team=u.role==='ADMIN'?num(b.team_id):u.team_id;
   check(team&&await one('SELECT id FROM teams WHERE id=?',team),'Choose a team');
   const audience=b.audience;check(['PERSONAL','TEAM','SUPERVISORS'].includes(audience),'Choose an audience');
   const recipient=audience==='PERSONAL'?num(b.recipient_id):null;
   if(recipient)check(await one('SELECT id FROM users WHERE id=? AND team_id=? AND active=1',recipient,team),'Choose a team member');
   if(audience==='PERSONAL')check(recipient,'Choose a recipient');
   const body=str(b.body,4000);check(body,'Enter a message');
   const tags=[...new Set(String(b.tags||'').split(',').map(t=>t.trim().slice(0,40)).filter(Boolean))].slice(0,12);
   let due=null;if(b.due_at){const d=new Date(b.due_at);check(Number.isFinite(d.getTime()),'Invalid due date');due=d.toISOString()}
   const file=b.file?await workFile(b.file.name,b.file.data):null;
   await tx(async()=>{
    const r=await run('INSERT INTO team_work_items(team_id,author_id,audience,recipient_id,body,tags,due_at,created_at,file_name,file_data,preview) VALUES(?,?,?,?,?,?,?,?,?,?,?)',team,u.id,audience,recipient,body,JSON.stringify(tags),due,now(),file?.name||null,file?.data||null,file?.preview||null);
    const people=await q('SELECT id,role,team_id FROM users WHERE active=1 AND team_id=?',team);
    for(const person of people)if(person.id!==u.id&&allowed(person,{team_id:team,audience,recipient_id:recipient,author_id:u.id}))
     await run('INSERT INTO notifications(user_id,message,created_at) VALUES(?,?,?)',person.id,'New work assignment. Open My team to review it.',now());
    await event(u,'WORK_ASSIGNED',null,null,{team_id:team,item_id:Number(r.lastInsertRowid),audience});
   });json(res,201,{ok:true});return true;
  }
  const match=p.match(/^\/api\/work-board\/(\d+)\/(file|reply|complete)$/);
  if(match){
   const r=await item(u,Number(match[1]));
   if(match[2]==='file'&&m==='GET'){check(r.file_data,'No attachment',404);json(res,200,{name:r.file_name,data:r.file_data});return true}
   if(m==='POST')check(u.role!=='AUDITOR','Read-only account',403);
   if(match[2]==='reply'&&m==='POST'){
    const b=await input(req),body=str(b.body,2000);check(body,'Enter a reply');
    await tx(async()=>{
     const reply=await run('INSERT INTO team_work_replies(item_id,user_id,body,created_at) VALUES(?,?,?,?)',r.id,u.id,body,now());
     const author=await one('SELECT id,role,team_id,active FROM users WHERE id=?',r.author_id);
     if(author?.active&&author.id!==u.id&&allowed(author,r))await inbox.send(author.id,'WORK_REPLY',reply.lastInsertRowid,'New reply to a work assignment');
    });
    json(res,201,{ok:true});return true;
   }
   if(match[2]==='complete'&&m==='POST'){
    await input(req);await run('INSERT INTO team_work_completions(item_id,user_id,completed_at) VALUES(?,?,?) ON CONFLICT(item_id,user_id) DO NOTHING',r.id,u.id,now());
    json(res,200,{ok:true});return true;
   }
  }
  return false;
 }
 return {route};
}
