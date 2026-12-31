const app=document.querySelector('#app'),toast=document.querySelector('#toast');let me,page='dashboard',users=[],teams=[],openCall=null,filters={q:'',status:'',tag:'',offset:0},callOffset=0,callFilters={outcome:'',tag:''},pending=false,toastTimer;
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const val=v=>E(v??'');const statuses=['NEW','COLD','WARM','HOT','FROZEN','NEGOTIATION','SALE_PENDING','SALE','LOST','DNC'];const outcomes=['CONNECTED','NO_ANSWER','BUSY','UNREACHABLE','WRONG_NUMBER','DNC','FAILED'];const scoreMax={opening:10,communication:15,requirements:20,knowledge:15,objections:15,professionalism:10,closing:10,documentation:5};const fmt=v=>v?new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}):'—';const istInput=v=>{if(!v)return '';const d=new Date(v);return Number.isFinite(d.getTime())?new Date(d.getTime()+19800000).toISOString().slice(0,16):''};const local=v=>v?new Date(new Date(v).getTime()-new Date(v).getTimezoneOffset()*60000).toISOString().slice(0,16):'';const human=s=>String(s||'—').replaceAll('_',' ');const lid=n=>'BI-'+String(n).padStart(6,'0');const cid=n=>'CALL-'+String(n).padStart(6,'0');const pill=s=>`<span class="pill ${E(s)}">${E(human(s))}</span>`;const canAudit=()=>me.role!=='ASSOCIATE';const canWrite=()=>me.role!=='AUDITOR';const isHigh=()=>['ADMIN','MANAGER'].includes(me.role);const arr=v=>{try{return JSON.parse(v||'[]')}catch{return []}};
// Toasts. notify(message) is called from ~76 places and keeps that exact
// signature; what changed is that messages now stack instead of replacing one
// another, can be dismissed, and carry severity. Severity is read from the
// message only on clear wording -- anything ambiguous stays neutral, because a
// wrongly green failure is worse than a grey success.
const TOAST_BAD=/\b(fail(ed|s)?|error|unable|cannot|can't|invalid|rejected|denied|blocked|expired|too many|not confirmed|unavailable|required|does not|no longer|wrong)\b/i;
const TOAST_GOOD=/\b(saved|recorded|updated|created|approved|completed?|accepted|sent|assigned|reset|changed|processed|attached|imported|enabled|disabled)\b/i;
function toastKind(message){
 if(TOAST_BAD.test(message))return 'bad';
 if(TOAST_GOOD.test(message))return 'good';
 return 'info';
}
function notify(message,kind){
 const text=String(message??'');
 if(!text)return;
 const k=kind||toastKind(text);
 toast.className='stack';
 const el=document.createElement('div');
 el.className='bi-toast';el.dataset.kind=k;
 el.innerHTML='<span class="bi-toast-mark" aria-hidden="true"></span>'+
  '<p class="bi-toast-text"></p>'+
  '<button type="button" class="bi-toast-x" aria-label="Dismiss message">\u00d7</button>'+
  '<span class="bi-toast-life" aria-hidden="true"></span>';
 el.querySelector('.bi-toast-text').textContent=text;
 el.querySelector('.bi-toast-mark').textContent=k==='bad'?'!':k==='good'?'\u2713':'\u2022';
 let timer=0;
 const close=()=>{
  clearTimeout(timer);
  el.classList.add('out');
  setTimeout(()=>{el.remove();if(!toast.children.length)toast.className=''},220);
 };
 el.querySelector('.bi-toast-x').addEventListener('click',close);
 toast.append(el);
 // Oldest first: a burst of saves must not bury the one failure among them.
 while(toast.children.length>4)toast.firstElementChild.remove();
 timer=setTimeout(close,k==='bad'?9000:5000);
 return el;
}
async function api(path,method='GET',data){const options={method,headers:{}};if(data instanceof File){options.body=data;options.headers['Content-Type']=data.type||'application/octet-stream'}else if(data!==undefined){options.body=JSON.stringify(data);options.headers['Content-Type']='application/json'}let r;try{r=await fetch('/api'+path,{...options,signal:AbortSignal.timeout((['/email/run','/provider/run','/push/run'].includes(path)||path.startsWith('/insights/'))?55000:path==='/me'?12000:20000)});}catch(e){throw new Error('Cannot reach the sales server. Check the connection and retry.')}let j;try{j=await r.json()}catch(e){throw new Error('Unexpected server response. Open the BI Sales server URL, not a static preview.');}if(!r.ok){const e=new Error(j.error||'Request failed');e.data=j;e.status=r.status;throw e}return j}
const button=(t,action,cl='')=>`<button type="button" class="${cl}" data-action="${E(action)}">${E(t)}</button>`;
const opts=(list,v)=>list.map(x=>{let value=typeof x==='object'?x.value:x,label=typeof x==='object'?x.label:human(x);return `<option value="${E(value)}" ${String(value)===String(v??'')?'selected':''}>${E(label)}</option>`}).join('');
const field=(name,label,value='',type='text',required=false,wide=false)=>`<label class="${wide?'wide':''}">${E(label)}${required?' *':''}<input name="${name}" type="${type}" ${type==='tel'?'inputmode="tel" autocomplete="tel" pattern="\\+?[0-9]{7,15}" maxlength="16" title="Digits only. A 10-digit Indian number, or + and country code."':type==='email'?'inputmode="email" autocomplete="email"':''} ${type==='password'?'autocomplete="new-password"':''} value="${val(value)}" ${required?'required':''}></label>`;const textArea=(name,label,v='',required=false)=>`<label class="wide">${E(label)}${required?' *':''}<textarea name="${name}" ${required?'required':''}>${val(v)}</textarea></label>`;const select=(name,label,list,v,required=false)=>`<label>${E(label)}${required?' *':''}<select name="${name}" ${required?'required':''}>${opts(list,v)}</select></label>`;const checked=(name,label,v=false)=>`<label class="check wide"><input type="checkbox" name="${name}" ${v?'checked':''}>${E(label)}</label>`;
function formData(form){const b=Object.fromEntries(new FormData(form));for(const el of form.querySelectorAll('input[type=checkbox]'))b[el.name]=el.checked;for(const k of ['follow_up'])if(b[k])b[k]=new Date(b[k]).toISOString();return b}
function table(headers,rows){return rows.length?`<div class="tablewrap"><table role="table"><thead><tr>${headers.map(h=>`<th scope="col">${E(h||'Actions')}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map((x,i)=>`<td data-label="${E(headers[i]||'Actions')}"><div class="cell-content">${x}</div></td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'<div class="empty">No records yet.</div>'}
function title(t,d,actions=''){return `<div class="head"><div><h1>${E(t)}</h1><div class="muted">${E(d)}</div></div><div class="row">${actions}</div></div>`}
const navIcons={clientreviews:'✓',tools:'☰',workspace:'⌂',datasheet:'▤',entry:'＋',teamspace:'♟',teamchat:'◌',profile:'◎',dashboard:'◈',productivity:'◷',workday:'◎',leads:'▤',pipeline:'▥',queue:'☎',calls:'◷',reminders:'◉',reports:'▧',allocation:'⇄',audits:'✓',floor:'▦',team:'♟',notifications:'◌',settings:'⚙',procurement:'✚',campaigns:'⚑',coaching:'✎',scores:'◎',commissions:'₹',email:'✉',loginactivity:'◈',command:'▦',auditassign:'✓',revenue:'₹',tagcatalog:'◇',workrules:'◷',integrations:'◐',activity:'≡'};
// One navigation map drives the desktop sidebar, mobile menu and page headings.
const navigationGroups=[
 ['workspace-group','Workspace',['workspace','command','workday']],
 ['customers-group','Customers',['entry','datasheet','importsheet','leads','procurement','pipeline','reminders','calls','campaigns','clientreviews','handoffs']],
 ['team-group','Team',['teamspace','teamchat','team','allocation','workrules']],
 ['quality-group','Quality',['audits','auditassign','coaching','scores','floor']],
 ['revenue-group','Revenue',['revenue','commissions']],
 ['insights-group','Reports',['activity','productivity','reports']],
 ['account-group','Account',['profile','notifications','loginactivity','settings']],
 ['admin-group','Administration',['email','tagcatalog','integrations']]
];
function currentNavKey(){
 if(['lead-detail','lead-tags'].includes(page))return 'leads';
 if(page==='target-reviews')return 'productivity';
 if(page==='call-detail')return me.role==='AUDITOR'?'audits':'calls';
 if(page==='productivity-detail')return 'productivity';
 if(page==='user-profile')return 'team';
 if(page==='entry')return 'entry';
 return page;
}
function activeNav(key){return currentNavKey()===key}
function unreadBadge(){return `<span class="unread-count" data-unread-count ${unreadCount?'':'hidden'}>${unreadCount>99?'99+':E(unreadCount)}</span>`}
function workspaceItems(){
 let nav=[['workspace','Home'],...(canWrite()?[['entry','Add customer']]:[]),['datasheet',me.role==='ASSOCIATE'?'My customer records':'Customer records'],['teamspace','My team'],['profile','My profile'],['workday',me.role==='ASSOCIATE'?'My daily activity':'Daily activity'],...(me.role!=='AUDITOR'?[['productivity',me.role==='ASSOCIATE'?'My productivity':'Team productivity']]:[]),...(canAudit()?[['command','Command centre'],['auditassign','Review assignments'],...((isHigh()||me.role==='TL')?[['workrules','Workday management']]:[]),...(isHigh()?[['tagcatalog','Tag catalogue']]:[])]:[]),...(me.role!=='AUDITOR'?[['revenue','Revenue & handover']]:[]),['leads','Lead directory'],['procurement','Prospect research'],['campaigns','Campaigns'],['pipeline','Sales pipeline'],['calls','Conversation history'],['reminders','Follow-ups'],['reports','Performance reports'],['coaching','Coaching'],...(me.role!=='AUDITOR'?[['commissions','Commissions']]:[]),...((isHigh()||me.role==='TL')?[['allocation','Lead allocation']]:[]),...(canAudit()?[['audits','Audit queue'],['floor','Live floor']]:[]),...(['ADMIN','MANAGER'].includes(me.role)?[['team','Team & users']]:[]),...(me.role==='ADMIN'?[['email','Email operations'],['integrations','Integration readiness']]:[]),['notifications','Notifications'],['loginactivity','Sign-in activity'],['settings','Settings']];if(me.role==='ASSOCIATE')nav=nav.filter(([key])=>['workspace','entry','datasheet','importsheet','teamspace','teamchat','profile','workday','productivity','leads','calls','reminders','reports','coaching','commissions','revenue','notifications','loginactivity','settings'].includes(key));

 nav.push(['teamchat','Team chat']);
 nav.push(['scores',me.role==='ASSOCIATE'?'My score':'Quality scores']);
 if(isHigh())nav.push(['clientreviews','Client reviews']);
 if(canWrite())nav.push(['importsheet','Import sheet']);
 if(isHigh()||me.role==='TL')nav.push(['handoffs','Lead handoffs']);
 if(me.role!=='ASSOCIATE')nav.push(['activity','Activity history']);

 return nav;
}

function navigationTree(nav){
 const byKey=new Map(nav);
 return navigationGroups.map(([id,label,keys])=>({id,label,items:keys.filter(k=>byKey.has(k)).map(k=>[k,byKey.get(k)])})).filter(g=>g.items.length);
}
function navigationGroupFor(key,nav=workspaceItems()){
 return navigationTree(nav).find(g=>g.items.some(([k])=>k===key));
}
function workspaceNav(nav,compact=false){
 const current=currentNavKey();
 return navigationTree(nav).map(g=>{
  const selected=g.items.some(([k])=>k===current);
  const links=g.items.map(([k,label])=>`<button type="button" class="nav-link ${activeNav(k)?'active':''}" data-action="nav:${k}" ${activeNav(k)?'aria-current="page"':''}><span class="nav-icon" aria-hidden="true">${navIcons[k]||'•'}</span><span>${E(label)}</span>${k==='notifications'?unreadBadge():''}</button>`).join('');
  return `<details class="nav-section ${selected?'is-current':''}" ${selected?'open':''}><summary><span>${E(g.label)}</span><span class="nav-chevron" aria-hidden="true">⌄</span></summary><div class="nav-children">${links}</div></details>`;
 }).join('');
}
function sidebarPrimary(nav){
 const preferred=me.role==='ASSOCIATE'
  ?['workspace','entry','datasheet','importsheet','pipeline','reminders','teamspace','productivity','scores']
  :['workspace','command','datasheet','importsheet','handoffs','pipeline','teamspace','audits','reports','team'];
 const current=currentNavKey();
 const keys=[...new Set([...preferred,...(nav.some(([k])=>k===current)?[current]:[])])];
 return '<div class="sidebar-primary"><div class="sidebar-caption">WORKSPACE</div>'+keys.flatMap(k=>nav.filter(([key])=>key===k).map(([key,label])=>`<button type="button" class="nav-link ${activeNav(key)?'active':''}" data-action="nav:${key}" ${activeNav(key)?'aria-current="page"':''}><span class="nav-icon" aria-hidden="true">${navIcons[key]||'•'}</span><span>${E(label)}</span></button>`)).join('')+`<button type="button" class="nav-link all-tools" data-action="opennav" aria-haspopup="dialog" aria-controls="workspace-menu"><span class="nav-icon" aria-hidden="true">☰</span><span>All tools</span></button></div>`;
}
function toolsPage(){
 page='tools';
 layout(title('Workspace navigation','Browse the sections available to your role.')+`<nav class="navigation-directory" aria-label="Workspace directory">${workspaceNav(workspaceItems())}</nav>`);
}
function mobileNav(nav,role){
 const choices=role==='ASSOCIATE'?[['workspace','Home'],['entry','Add'],['datasheet','Records']]:
 [['workspace','Home'],['datasheet','Records'],['command','Centre']];
 const allowed=new Set(nav.map(([key])=>key));
 return `<nav class="mobile-nav" aria-label="Quick navigation">${choices.filter(([k])=>allowed.has(k)).map(([k,label])=>`<button type="button" class="${activeNav(k)?'active':''}" data-action="nav:${k}" ${activeNav(k)?'aria-current="page"':''}><span class="mobile-nav-icon" aria-hidden="true">${navIcons[k]||'•'}</span><span>${E(label)}</span></button>`).join('')}<button type="button" data-action="opennav" aria-haspopup="dialog" aria-controls="workspace-menu"><span class="mobile-nav-icon" aria-hidden="true">☰</span><span>Menu</span></button></nav>`;
}
function mobileWorkspaceMenu(nav){
 return `<dialog class="workspace-menu" id="workspace-menu" aria-labelledby="workspace-menu-title"><div class="workspace-menu-head"><div><h2 id="workspace-menu-title">Workspace menu</h2><small>${E(human(me.role))}</small></div><button type="button" data-action="closenav" aria-label="Close workspace menu">×</button></div><nav class="nav workspace-menu-links" aria-label="All workspace sections">${workspaceNav(nav,true)}</nav></dialog>`;
}
function accountMenu(){
 return `<details class="account-control"><summary aria-label="Account menu for ${E(me.name)}"><span class="profile-initial" aria-hidden="true">${E(me.name.slice(0,1).toUpperCase())}</span><span class="account-name"><b>${E(me.name)}</b><small>My account</small></span><span class="account-chevron" aria-hidden="true">⌄</span></summary>
 <div class="account-popover"><div class="account-identity"><b>${E(me.name)}</b><small>@${E(me.username)} · ${E(me.role)}</small></div>
 ${button('My profile','nav:profile')}<button type="button" data-learning="tutorial" aria-pressed="${tutorialEnabled}">Tutorial <span>${tutorialEnabled?'On':'Off'}</span></button>
 ${button('Sign out','logout','account-signout')}</div></details>`;
}
document.addEventListener('click',e=>{
 for(const menu of document.querySelectorAll('.account-control[open]')){
  if(!menu.contains(e.target)||e.target.closest('.account-popover [data-action]'))menu.open=false;
 }
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape')for(const menu of document.querySelectorAll('.account-control[open]')){menu.open=false;menu.querySelector('summary').focus()}
});
function layout(content,liveRoot=null){if(!liveRoot)trackWorkspacePage();if(liveRoot){if(!liveRoot.isConnected)return;const fragment=document.createElement("template");fragment.innerHTML=content;const fresh=fragment.content.querySelector("[data-live-list]");if(fresh){const top=liveRoot.querySelector(".customer-records")?.scrollTop;liveRoot.replaceChildren(...fresh.childNodes);if(top!=null){const list=liveRoot.querySelector(".customer-records");if(list)list.scrollTop=top}}return;}if(playbackUrl){URL.revokeObjectURL(playbackUrl);playbackUrl=null}applyDirection();const nav=workspaceItems();app.innerHTML=`<div class="layout"><a class="skip-link" href="#main-content">Skip to main content</a><aside class="desktop-sidebar"><div class="brand"><img class="brand-symbol brand-image" src="/brand-mark.webp" alt="" aria-hidden="true"><div>BI Sales<small>BHARAT INFOTECHS</small></div></div><nav class="nav" aria-label="Workspace pages">${sidebarPrimary(nav)}</nav><div class="asidefoot">Bharat Infotechs</div></aside><div class="main"><header class="top"><div class="top-label"><small>${E(navigationGroupFor(currentNavKey(),nav)?.label||'BI Sales')} / BI Sales</small><b>${E(nav.find(x=>x[0]===currentNavKey())?.[1]||'Workspace')}</b></div><div class="row desktop-top-actions">${page!=='workspace'&&currentRoute?button('Back','backpage'):''}<button type="button" class="cmd-open" data-action="palette" aria-label="Quick search"><span aria-hidden="true">\u2315</span> Search <kbd>Ctrl K</kbd></button>${accountMenu()}<button type="button" data-action="nav:notifications">Notifications <span data-unread-count class="unread-count" ${unreadCount?'':'hidden'}>${unreadCount>99?'99+':E(unreadCount)}</span></button></div><div class="mobile-top-actions">${page!=='workspace'&&currentRoute?button('Back','backpage'):''}<button type="button" data-action="nav:notifications" aria-label="Notifications">🔔 ${unreadBadge()}</button>${accountMenu()}</div></header>${learningBar()}<main id="main-content" tabindex="-1">${learningTip(currentNavKey())}${openCall&&me.role!=='ASSOCIATE'?`<div class="callnotice"><span><b>Open call ${cid(openCall.id)}</b> · Disposition required before the next call.</span>${button('Resume','call:'+openCall.id)}</div>`:''}${content}</main></div>${mobileNav(nav,me.role)}${mobileWorkspaceMenu(nav)}</div>`}
// Which interface direction a page uses. The three screens have different jobs:
// an associate entering customers on a phone, a manager reading records all day,
// and a command centre left open on a monitor across the room. The scope is a
// data attribute on <html>; every token in style.css follows from it.
function directionFor(pageName,role){
 // One direction per person, not per page. Scoping it per page meant an
 // associate's home was dark and their team page light, so the workspace
 // changed appearance underneath them as they navigated. An associate works
 // across all of these screens in one sitting; a supervisor is the one who
 // moves between reading records and watching a wall display.
 if(role==='ASSOCIATE')return 'signal';
 if(['command','floor'].includes(pageName))return 'floor';
 return 'ledger';
}
// One place writes the scope, so a host without a document element (a test
// sandbox, a server-side render) degrades to the default rather than throwing
// on the way into the login screen.
function setScope(name){
 const el=document.documentElement;
 if(el&&el.dataset&&el.dataset.ui!==name)el.dataset.ui=name;
 return name;
}
function applyDirection(){
 return setScope(me?directionFor(currentNavKey(),me.role):'ledger');
}

// Quick search. Built from workspaceItems() rather than its own list, so it can
// never offer a page the signed-in role is not authorized for, and never falls
// behind when navigation changes.
let paletteOpen=false;
function openPalette(){
 if(paletteOpen||!me)return;
 paletteOpen=true;
 const opener=document.activeElement;
 const items=workspaceItems().map(([key,label])=>({key,label,group:navigationGroupFor(key)?.label||''}));
 const host=document.createElement('div');
 host.className='cmd-scrim';
 host.innerHTML='<div class="cmd-box" role="dialog" aria-modal="true" aria-label="Quick search">'+
  '<input type="text" class="cmd-input" placeholder="Search pages" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-autocomplete="list">'+
  '<div class="cmd-list" id="cmd-list" role="listbox"></div>'+
  '<div class="cmd-foot"><span>Up and down to move</span><span>Enter to open</span><span>Esc to close</span></div></div>';
 document.body.append(host);
 const input=host.querySelector('.cmd-input'),list=host.querySelector('.cmd-list');
 let shown=items,sel=0;
 const draw=()=>{
  if(!shown.length){list.innerHTML='<p class="cmd-empty">No page matches that. Try part of its name.</p>';return}
  list.innerHTML=shown.map((it,i)=>`<button type="button" class="cmd-item" role="option" aria-selected="${i===sel}" data-i="${i}"><span class="cmd-mark" aria-hidden="true">${E(navIcons[it.key]||'\u2022')}</span><b></b><small></small></button>`).join('');
  [...list.children].forEach((el,i)=>{
   el.querySelector('b').textContent=shown[i].label;
   el.querySelector('small').textContent=shown[i].group;
   el.addEventListener('click',()=>run(i));
  });
  list.querySelector('[aria-selected="true"]')?.scrollIntoView?.({block:'nearest'});
 };
 const close=()=>{
  paletteOpen=false;host.remove();
  document.removeEventListener('keydown',onKey,true);
  if(opener&&opener.isConnected&&typeof opener.focus==='function')opener.focus();
 };
 const run=i=>{const it=shown[i];close();if(it)go(it.key)};
 const onKey=e=>{
  if(e.key==='Escape'){e.preventDefault();close()}
  else if(e.key==='ArrowDown'){e.preventDefault();sel=Math.min(sel+1,shown.length-1);draw()}
  else if(e.key==='ArrowUp'){e.preventDefault();sel=Math.max(sel-1,0);draw()}
  else if(e.key==='Enter'){e.preventDefault();run(sel)}
 };
 input.addEventListener('input',()=>{
  const q=input.value.trim().toLowerCase();
  shown=items.filter(it=>(it.label+' '+it.group).toLowerCase().includes(q));
  sel=0;draw();
 });
 host.addEventListener('mousedown',e=>{if(e.target===host)close()});
 document.addEventListener('keydown',onKey,true);
 draw();input.focus();
}
document.addEventListener('keydown',e=>{
 if((e.metaKey||e.ctrlKey)&&!e.altKey&&e.key.toLowerCase()==='k'){e.preventDefault();openPalette()}
});

let loginIntroPlayed=false;function login(error='',username=''){resetActivityState();setScope('ledger');currentRoute=null;contextOwner=null;contextAt=0;contextRequest=null;if(playbackUrl){URL.revokeObjectURL(playbackUrl);playbackUrl=null}const intro=!loginIntroPlayed;loginIntroPlayed=true;app.innerHTML=`<div class="login login-stage ${intro?'intro':''}"><div class="login-grid"><div class="card login-panel"><div class="brand"><img class="brand-symbol brand-image" src="/brand-mark.webp" alt="" aria-hidden="true"><div>BI Sales<small>BHARAT INFOTECHS</small></div></div>${learningBar()}<div class="eyebrow">SALES OPERATIONS PLATFORM</div><h1>Welcome back</h1>${learningTip("login")}<p class="muted">Sign in to your sales workspace.</p><p class="security-note">For account security, each sign-in is logged with device and approximate network location. A security email is sent to your registered address.</p>${error?`<div class="notice error" role="alert">${E(error)} ${button('Retry connection','retryboot')}</div>`:''}<form data-form="login">${field('username','Username',username,'text',true).replace('<input ','<input autocomplete="username" ')}<div class="password-field">${field('password','Password','','password',true).replace('new-password','current-password').replace('<input ','<input id="login-password" ')}<button type="button" aria-controls="login-password" data-action="showpassword" aria-label="Show password" aria-pressed="false">Show</button></div><button class="primary">Sign in</button></form><div class="actions">${button('Forgot password?','forgot')}<button type="button" data-install>Install BI Sales</button></div></div><div class="login-brand"><div class="brand-emblem"><img class="brand-image brand-seal" src="/brand-seal.webp" alt="Bharat Infotechs seal"></div><div class="brand-word">BHARAT INFOTECHS</div><div class="brand-sub">BI SALES · SALES OPERATIONS</div><p>Connect. Document. Convert.</p></div></div></div>`}
function recovery(token=''){app.innerHTML=`<div class="login"><div class="card"><div class="brand"><img class="brand-symbol brand-image" src="/brand-mark.webp" alt="" aria-hidden="true"><div>BI Sales<small>BHARAT INFOTECHS</small></div></div><h1>${token?'Set your password':'Recover your account'}</h1><p class="muted">${token?'Choose a strong password of at least 12 characters.':'Enter the email registered by your administrator.'}</p><form data-form="${token?'recoveryreset':'recoveryrequest'}">${token?`<input type="hidden" name="token" value="${E(token)}">${field('password','New password','','password',true)}${field('confirm','Confirm password','','password',true)}`:field('email','Account email','','email',true)}<button class="primary">${token?'Save password':'Send recovery link'}</button></form><div class="actions">${button('Back to sign in','backlogin')}</div></div></div>`}
async function emailPage(){const rows=await api('/email/outbox');layout(title('Email operations','Persistent email queue · acceptance is not delivery',button('Send test to my email','emailtest')+button('Process next batch','emailrun','primary'))+`<section class="card"><p class="muted">Welcome, recovery, assignment, quality, commission and reminder notifications are stored in the database. Failed or uncertain sends require provider review.</p>${table(['Type','Recipient','Subject','Status','Updated','Provider / error'],rows.map(r=>[E(human(r.kind)),E(r.recipient),E(r.subject),pill(r.status),E(fmt(r.updated_at)),E(r.provider_id||r.error||'—')+(r.provider_id?button('Check delivery','emailrefresh:'+r.id):'')]))}</section>`)}
let contextOwner=null,contextAt=0,contextRequest=null;
async function refreshContext(force=false){
 const owner=me?.id;
 if(!owner)return;
 if(!force&&contextOwner===owner&&Date.now()-contextAt<30000)return;
 if(contextRequest?.owner===owner)return contextRequest.promise;
 const promise=(async()=>{
 const [u,t,c]=await Promise.all([api('/users'),api('/teams'),api('/calls?mine_open=1')]);
 if(me?.id!==owner)return;
 users=u;teams=t;openCall=c.rows[0]||null;contextOwner=owner;contextAt=Date.now();
 })();
 contextRequest={owner,promise};
 try{return await promise}finally{if(contextRequest?.promise===promise)contextRequest=null}
}
async function go(p){recordRoute({kind:'page',key:p});page=p;try{
 if(p==='workspace'){
  await workspaceHome();
  refreshContext().catch(()=>{});
  return;
 }
 if(p==='scores')return await scorePage();if(p==='tools')return toolsPage();if(p==='activity'){if(me.role==='ASSOCIATE')return await go('workspace');return await activityPage();}
 layout('<section class="page-loading" role="status"><span class="loading-indicator" aria-hidden="true"></span><div><h2>Opening workspace section</h2><p class="muted">Loading the latest server records.</p></div></section>');
 if(p==='clientreviews')return await clientReviewQueue();
 if(p==='importsheet')return importPage();
 if(p==='handoffs')return await handoffInbox();
 if(['team','teamspace','teamchat','allocation','leads','campaigns','procurement'].includes(p))await refreshContext();
 if(p==='workspace')return await workspaceHome();if(p==='entry'){if(me.role==='ASSOCIATE'){layout(quickEntry());return}return await entryPage('lead');}if(p==='datasheet')return await dataSheet();if(p==='teamspace')return await teamSpace();if(p==='teamchat')return await teamChatPage();if(p==='profile')return profilePage();if(p==='workday'){await workday();refreshPresence();return}if(p==='productivity')return await productivityPage();if(p==='command'){await commandCentre();refreshProductivity();return}if(p==='tagcatalog')return await tagCatalogPage();if(p==='workrules')return await workRules();if(p==='revenue')return await revenuePage();if(p==='auditassign')return await auditAssignments();if(p==='procurement')return await procurement();if(p==='campaigns')return await campaigns();if(p==='coaching')return await coachingPage();if(p==='commissions')return await commissions();if(p==='dashboard')return await dashboard();if(p==='leads')return await leads();if(p==='calls'||p==='audits')return await calls();if(p==='team')return await team();if(p==='notifications')return await notifications();if(p==='integrations')return await integrationPage();if(p==='settings')return settings();if(p==='loginactivity')return await loginActivity();if(p==='email')return await emailPage();if(p==='reports')return await reports();if(p==='allocation')return await allocation();if(p==='reminders')return await reminders();if(p==='pipeline')return await pipeline();if(p==='queue')return await go('workday');if(p==='floor')return await floor();return await dashboard()}catch(e){if(e.status===401){me=null;login('Session expired. Please sign in again.');return}layout(title('Unable to load this page','The workspace is still available.',button('Retry','nav:'+p,'primary'))+`<section class="card" role="alert"><h2>Connection or data error</h2><p>${E(e.message)}</p>${e.data?.reference&&me.role==='ADMIN'?'<p>Reference '+E(e.data.reference)+'</p>':''}<p class="muted">Your existing records have not been reset.</p></section>`);}}
async function dashboard(){const d=await api('/dashboard'),counts=Object.fromEntries(d.distribution.map(x=>[x.status,x.n]));const shortcuts=canWrite()?[['+','Add a lead','Procure or enter a new business','newlead'],['↑','Import leads','Upload a CSV from your existing forms','import'],['+','Customer entry','Save lead details and conversation notes','entrynew'],['▥','Sales pipeline','See leads grouped by classification','nav:pipeline']]:[['✓','Audit queue','Review completed calls','nav:audits'],['▦','Live floor','See open team call records','nav:floor'],['▧','Reports','Review quality and performance','nav:reports'],['▥','Sales pipeline','View lead classifications','nav:pipeline']];layout(`<section class="welcome"><div><span class="eyebrow">SALES COMMAND CENTRE</span><h1>Welcome, ${E(me.name.split(' ')[0])}</h1><p>Manage prospects, customer conversations and sales performance in one place.</p><div class="row">${canWrite()?button('Add customer entry','entrynew','primary'):button('Review calls','nav:audits','primary')}${button('Refresh','nav:dashboard')}</div></div><div class="welcome-side"><span class="live-dot"></span> Workspace online<br><small>${E(human(me.role))} · India Standard Time</small><br><small>Calling: ${me.exotel?'Provider configured':'Manual mode'}</small></div></section><div class="metrics">${[['Total leads',d.leads,'▤'],['Calls today',d.calls,'☎'],['Pending audits',d.pending,'✓'],['Average quality',d.quality==null?'—':d.quality+'/100','◈']].map(([n,v,i])=>`<div class="card metric"><span class="metric-icon">${i}</span><span class="muted">${n}</span><strong>${E(v)}</strong></div>`).join('')}</div><div class="section-label">Quick actions</div><div class="shortcuts">${shortcuts.map(([i,n,d,a])=>`<button class="shortcut" data-action="${a}"><span class="shortcut-icon">${i}</span><span><b>${n}</b><small>${d}</small></span><span class="arrow">›</span></button>`).join('')}</div>${d.leads===0&&canWrite()?`<section class="card onboarding"><h2>Set up your first sales operation</h2><p>No live leads yet. Your dashboard will update as your team adds real records.</p><div class="row">${me.role==='ADMIN'?button('1. Create team & users','nav:team'):''}${button('Add first lead','newlead','primary')}${button('Import existing data','import')}</div></section>`:''}<div class="grid2"><section class="card"><div class="row spread"><h2>Lead pipeline</h2>${button('View board','nav:pipeline')}</div>${statuses.map(s=>`<div class="barrow"><span>${pill(s)}</span><progress max="${Math.max(1,d.leads)}" value="${counts[s]||0}"></progress><b>${counts[s]||0}</b></div>`).join('')}</section><section class="card"><div class="row spread"><h2>Follow-ups due</h2>${button('Open inbox','nav:reminders')}</div>${table(['Business','Due',''],d.followups.map(x=>[E(x.business),E(fmt(x.follow_up)),button('Open','lead:'+x.id)]))}</section></div><section class="card"><h2>Today's calling performance</h2>${table(['Associate','Attempts','Connected'],d.performance.map(x=>[E(x.name),E(x.calls),E(x.connected)]))}</section>`)}
let pipelineStage='';
async function pipeline(liveRoot=null){
 const groups=await api('/pipeline');
 const order=['HOT','WARM','NEGOTIATION','SALE_PENDING','SALE','COLD','FROZEN','LOST','DNC'];
 const classified=order.map(s=>groups.find(g=>g.status===s)).filter(Boolean);
 const unclassified=groups.find(g=>g.status==='NEW');
 const choices=[...classified,...(unclassified?[unclassified]:[])];
 if(!choices.some(g=>g.status===pipelineStage))pipelineStage=classified.find(g=>g.total>0)?.status||'HOT';
 const selected=choices.find(g=>g.status===pipelineStage);
 const tile=g=>`<button type="button" class="pipeline-tile ${E(g.status)}" data-action="pipelinepick:${E(g.status)}" aria-pressed="${g.status===pipelineStage}"><span>${E(g.status==='NEW'?'Unclassified':human(g.status))}</span><strong>${E(g.total)}</strong></button>`;
 layout(title('Sales pipeline','Select a classification to view its leads.',button('Lead directory','nav:leads'))+
 `<div data-live-list class="pipeline-dashboard"><section class="card"><div class="row spread"><h2>Classifications</h2><small>${E(classified.reduce((n,g)=>n+Number(g.total),0))} classified leads</small></div><div class="pipeline-tiles">${classified.map(tile).join('')}</div>${unclassified?`<div class="pipeline-unclassified"><small>Awaiting classification</small>${tile(unclassified)}</div>`:''}</section>
 <section class="card"><div class="row spread"><h2>${E(pipelineStage==='NEW'?'Unclassified leads':human(pipelineStage)+' leads')}</h2><small>${E(selected?.total||0)} total</small></div>
 <div class="pipeline-results">${(selected?.rows||[]).map(l=>`<article class="pipeline-record"><div><small>${lid(l.id)}</small><h3>${E(l.business)}</h3><small>${E(l.city||'Location not added')} · ${E(l.owner_name||'Unassigned')}${l.owner_id?' · '+E(employeeCode(l.owner_id)):''}</small><div class="tagline">${arr(l.tags).map(t=>`<span class="tag">${E(t)}</span>`).join('')}</div><small>${l.follow_up?'Follow-up · '+E(fmt(l.follow_up)):'No follow-up scheduled'}</small></div><div class="actions">${button('Open lead','lead:'+l.id)}${canWrite()?button('Tag / schedule','taglead:'+l.id):''}</div></article>`).join('')||'<p class="empty-lane">No leads in this classification.</p>'}</div>${selected&&selected.total>selected.rows.length?button('View all in directory','stage:'+pipelineStage):''}</section></div>`,liveRoot);
}
async function floor(liveRoot=null){const d=await api('/floor');layout(title('Live floor','Open call records · not a live audio monitor',button('Refresh','nav:floor'))+`<div data-live-list><section class="card queue-summary"><div><span class="eyebrow">OPEN CALL RECORDS</span><strong>${E(d.total)}</strong><small>Updated ${E(fmt(d.as_of))}</small></div></section><section class="card">${table(['Associate','Business','Mode','Provider status','Elapsed',''],d.rows.map(c=>[E(c.agent),E(c.business),E(c.mode),E(c.provider_status||'Manual / unknown'),`<span data-start="${E(c.started_at)}">—</span>`,button('Open','call:'+c.id)]))}<p class="muted">Elapsed time measures the open portal record, not verified talk time. Recordings are available after authorized capture.</p></section></div>`,liveRoot)}
// Customer records use a fluid layout so the primary actions remain visible
// at every screen width. All actions open the same permission-checked workflows.
function customerRecords(rows,{showOwner=true}={}){
 if(!rows.length)return '<div class="empty">No customer records found.</div>';
 return `<div class="customer-records" role="region" aria-label="Customer records, scroll to view more" tabindex="0">${rows.map(l=>{
  const tags=arr(l.tags).filter(t=>typeof t==='string');
  return `<article class="customer-record">
   <div class="customer-identity"><small>${E(lid(l.id))}</small>
    <button type="button" class="customer-name" data-action="lead:${E(l.id)}">${E(l.business||'Unnamed customer')}</button>
    <span class="customer-meta">${E([l.contact,l.city].filter(Boolean).join(' · ')||'Contact details not added')}</span>
   </div>
   <div class="customer-facts"><span class="customer-phone">${E(l.phone||'No number')}</span>
    <div class="customer-badges">${pill(l.status||'NEW')}${tags.map(t=>`<span class="tag">${E(t)}</span>`).join('')}</div>
    ${showOwner?`<small>Owner · ${E(l.owner_name||'Unassigned')}</small>`:''}
    ${l.follow_up?`<small>Follow-up · ${E(fmt(l.follow_up))}</small>`:''}
   </div>
   <div class="customer-record-actions">${button('Open record','lead:'+l.id,'primary')}${canWrite()?button('Add notes / recording','entrylead:'+l.id)+button('Tag / classify','taglead:'+l.id)+button('Send to management','forward:'+l.id):''}</div>
  </article>`;
 }).join('')}</div>`;
}
async function tagLead(id){
 recordRoute({kind:'tag',id});
 page='lead-tags';
 const [l]=await Promise.all([api('/leads/'+id),ensureTags()]);
 const locked=l.dnc||['DNC','SALE','SALE_PENDING'].includes(l.status);
 layout(title('Tag customer',lid(l.id)+' · '+l.business,button('Back to record','lead:'+id))+
  `<section class="card tag-editor"><h2>Customer classification</h2><p class="muted">Current status: ${E(human(l.status))}. Changes are saved to the server and recorded in the activity history.</p>
  ${locked?'<p role="status">This record is protected. Use the approval or contact-block workflow.</p>':
  `<form data-form="leadtags:${E(id)}"><div class="fields">
  ${select('classification','Customer status',[{value:'',label:'Keep current status'},...['COLD','WARM','HOT','FROZEN','NEGOTIATION','LOST']], '')}
  <label class="wide">Tags (comma separated)<input name="tags" maxlength="2100" value="${E(arr(l.tags).join(', '))}"></label>
  ${quickTagFields(arr(l.tags),true)}
  ${field('follow_up_ist','Next follow-up / meeting (IST)',istInput(l.follow_up),'datetime-local',!['LOST','DNC','SALE'].includes(l.status),true)}
  <p class="muted wide">Schedule the next contact in India Standard Time. Existing dates are retained until changed.</p></div>
  <div class="actions"><button class="primary" type="submit">Save tags and status</button>${button('Cancel','lead:'+id)}</div></form>`}</section>`);
}
async function leads(liveRoot=null){const query=new URLSearchParams(filters);const d=await api('/leads?'+query);layout(title('Lead Studio','Procure, organize, assign and work your leads.',canWrite()?button('Digital intake','nav:procurement')+button('Import sheet','import')+button('+ New lead','newlead','primary'):'')+`<section class="card"><form data-form="filter" class="filter"><input name="q" placeholder="Search business, phone, city" value="${E(filters.q)}"><select name="status">${opts([{value:'',label:'All statuses'},...statuses],filters.status)}</select><input name="tag" placeholder="Exact tag" value="${E(filters.tag)}"><button>Filter</button></form><div data-live-list>${customerRecords(d.rows)}<div class="pagination"><small>${d.total} leads</small>${filters.offset?button('Previous','leadprev'):''}${filters.offset+50<d.total?button('Next','leadnext'):''}</div></div></section>`,liveRoot)}
function assignment(l={}){if(!(isHigh()||me.role==='TL'))return '';const people=users.filter(x=>x.active&&x.role!=='AUDITOR');return select('team_id','Team',[{value:'',label:'Unassigned'},...teams.map(t=>({value:t.id,label:t.name}))],l.team_id)+select('owner_id','Owner',[{value:'',label:'Unassigned'},...people.map(u=>({value:u.id,label:u.name+' · '+u.role}))],l.owner_id)}
// Contact actions.
//
// The requirement is that employees are not made to place calls inside the app,
// and these do not: tel: hands the number to the phone's own dialler and wa.me
// opens WhatsApp. The portal still records the conversation afterwards rather
// than driving it. Before this, a number was inert text on every screen and an
// associate retyped it into their phone by hand.
//
// A lead marked do-not-call gets no contact control at all, on any screen.
function dialable(phone){
 const digits=String(phone||'').replace(/\D/g,'');
 return digits.length>=8?digits:'';
}
function contactActions(lead={},compact=false){
 const raw=String(lead.phone||'').trim();
 const digits=dialable(raw);
 if(!digits)return '';
 if(lead.dnc)return `<span class="pill DNC" title="Contact blocked for this customer">Contact blocked</span>`;
 const tel=raw.startsWith('+')?raw.replace(/[^\d+]/g,''):'+'+digits;
 const wa='https://wa.me/'+digits;
 if(compact){
  return `<span class="contact-actions compact">`+
   `<a class="contact-btn call" href="tel:${E(tel)}" aria-label="Call ${E(lead.business||raw)}" title="Call ${E(raw)}">\u260e</a>`+
   `<a class="contact-btn wa" href="${E(wa)}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp ${E(lead.business||raw)}" title="Open WhatsApp">\u2706</a>`+
   `</span>`;
 }
 return `<div class="contact-actions" role="group" aria-label="Contact this customer">`+
  `<a class="contact-btn call primary" href="tel:${E(tel)}"><span aria-hidden="true">\u260e</span> Call ${E(raw)}</a>`+
  `<a class="contact-btn wa" href="${E(wa)}" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">\u2706</span> WhatsApp</a>`+
  `<button type="button" class="contact-btn" data-action="copynumber:${E(tel)}"><span aria-hidden="true">\u29c9</span> Copy number</button>`+
  `</div>`;
}

function leadFields(l={},editing=false){return field('business','Business name',l.business,'text',true)+(!editing?field('phone','Phone',l.phone,'tel',true):'')+field('contact','Contact name',l.contact)+field('email','Email',l.email,'email')+field('city','City / state',l.city)+field('industry','Industry',l.industry)+field('source','Lead source',l.source)+field('website','Website / social URL',l.website)+field('budget','Budget',l.budget)+field('tags','Tags (comma separated)',arr(l.tags).join(', '))+quickTagFields(arr(l.tags))+textArea('requirement','Requirement / research notes',l.requirement)+assignment(l)+(editing&&!isHigh()?`<small class="wide">Commercial contact clearance · ${l.eligible?'Verified by management':'Awaiting management verification'}</small>`:checked('eligible','Contact source and commercial calling eligibility have been verified',!!l.eligible))+(editing?field('follow_up','Next follow-up',local(l.follow_up),'datetime-local'):'')}
function newLead(){return entryPage('lead')}
function contactSaleTags(l){
 const locked=l.dnc||['DNC','SALE','SALE_PENDING'].includes(l.status);
 const choices=[['COLD','Cold'],['WARM','Warm'],['HOT','Hot'],['FROZEN','Frozen'],['NEGOTIATION','Negotiation'],['LOST','Lost'],['SALE_PENDING','Sale requested']];
 return `<section class="card contact-status-panel"><div class="row spread"><h2>Contact status & sale</h2>${pill(l.status)}</div>
 <p class="muted">Choose the customer’s current stage. Sale requests go to management for approval.</p>
 ${locked?'<p role="status">This record is awaiting approval, approved or contact-blocked.</p>':
 `<form data-form="contactstatus:${E(l.id)}"><fieldset class="status-choices"><legend>Contact tagging</legend>
 ${choices.map(([v,label])=>`<label class="status-choice"><input type="radio" name="classification" value="${v}" ${l.status===v?'checked':''} required><span>${label}</span></label>`).join('')}
 </fieldset><label>Notes / sale details <textarea name="reason" maxlength="2000" placeholder="Required for a sale request"></textarea></label>
 <div class="actions"><button class="primary" type="submit">Save contact status</button></div></form>`}
 ${l.status==='SALE_PENDING'&&isHigh()&&!l.dnc?button('Review & approve sale','sale:'+l.id,'primary'):''}
 </section>`;
}
function employeeCode(id){return id?'BI-EMP-'+String(id).padStart(6,'0'):'System'}
function activityActor(id){
 const label=employeeCode(id);
 return id&&(isHigh()||me.role==='TL')?button(label,'actor:'+id,'text-action'):E(label);
}
async function lead(id){recordRoute({kind:'lead',id});page='lead-detail';const [l,cs]=await Promise.all([api('/leads/'+id),api('/campaigns'),ensureTags()]);layout(title(l.business,lid(l.id)+' · '+l.phone,(canWrite()?button('Tag / classify','taglead:'+id):'')+button('Communications','comm:'+id)+button('Back','nav:leads'))+`${contactActions(l)}${canWrite()?button('Forward to management','forward:'+id):''}<div class="row" style-placeholder>${pill(l.status)}<span class="pill">Review: ${E(human(l.client_review?.status||'PENDING'))}</span>${l.dnc?'<span class="pill DNC">Contact blocked</span>':''}${arr(l.tags).map(t=>`<span class="tag">${E(t)}</span>`).join('')}</div>${canWrite()?contactSaleTags(l):''}<div class="grid2"><section class="card"><h2>Lead details</h2>${canWrite()?`<form data-form="editlead:${id}"><div class="fields">${leadFields(l,true)}</div><div class="actions"><button class="primary">Save changes</button></div></form>`:`<p>${E(l.contact)} · ${E(l.city)}</p><div class="textblock">${E(l.requirement)}</div>`}</section><div>${clientReviewPanel(l)}${leadOps(l,cs)}<section class="card"><h2>Customer entry</h2>${canWrite()?button('Add conversation / recording','entrylead:'+id,'primary'):''}
 ${canWrite()&&!l.dnc?`<div class="actions">${button('Block future contact','dnc:'+id,'danger')}${isHigh()&&['SALE_PENDING','SALE'].includes(l.status)?button('Record verified sale','sale:'+id,'primary'):''}</div>`:''}</section><section class="card"><h2>Conversation history</h2>${table(['Call','Outcome',''],l.calls.map(c=>[E(fmt(c.started_at)),pill(c.outcome||c.phase),button('Review','call:'+c.id)]))}</section><section class="card"><h2>Lead activity</h2>${l.events.some(e=>e.action==='CUSTOMER_ENTRY_SAVED')?'<h3>Saved customer notes</h3>'+l.events.filter(e=>e.action==='CUSTOMER_ENTRY_SAVED').map(e=>{let note='';try{note=JSON.parse(e.detail).note||''}catch{}return `<div class="entry"><p>${E(note)}</p><small>${activityActor(e.actor_id)} · ${E(fmt(e.created_at))}</small></div>`}).join(''):''}${l.events.map(e=>`<div class="entry"><b>${E(human(e.action))}</b>${e.action==='LEAD_UPDATED'&&e.detail?(()=>{try{const reason=JSON.parse(e.detail).reason;return reason?'<p>'+E(reason)+'</p>':''}catch{return ''}})():''}${e.action==='CUSTOMER_ENTRY_SAVED'&&e.detail?`<p>${E((()=>{try{return JSON.parse(e.detail).note||''}catch{return ''}})())}</p>`: ''}<br><small>${activityActor(e.actor_id)} · ${E(fmt(e.created_at))}</small></div>`).join('')||'<p class="muted">No activity.</p>'}</section></div></div>`)}
async function forwardPage(id){
 recordRoute({kind:'forward',id});
 const [targets,history,lines]=await Promise.all([api('/lead-handoffs/targets?lead_id='+id),api('/leads/'+id+'/handoffs'),me.role==='ASSOCIATE'?api('/reporting-assignments'):Promise.resolve([])]);
 page='lead-detail';
 layout(title('Forward to management','The lead stays with its current owner until management reassigns it.',button('Back to lead','lead:'+id))+
  `<section class="card"><form data-form="handoffsend:${E(id)}"><div class="fields">
  ${select('target_id','Reviewer',[{value:'',label:'Choose manager, TL or admin'},...targets.map(t=>({value:t.id,label:t.name+' · '+employeeCode(t.id)+' · '+human(t.role)}))],lines[0]?.manager_id||'',true)}
  ${select('priority','Priority',['NORMAL','HIGH','URGENT'],'NORMAL',true)}
  ${textArea('reason','Reason and next steps','',true)}</div>
  <div class="actions"><button class="primary" ${targets.length?'':'disabled'}>Send for review</button></div></form></section>
  <section class="card"><h2>Handoff history</h2>${history.map(r=>`<div class="entry">${pill(r.status)} · ${E(fmt(r.created_at))}<p>${E(r.reason)}</p><small>${E(r.decision_note)}</small></div>`).join('')||'<p>No previous handoffs.</p>'}</section>`);
}
async function handoffInbox(){
 const rows=await api('/lead-handoffs');
 layout(title('Lead handoffs','Employee submissions and review decisions.',button('Refresh','nav:handoffs'))+
  `<section class="card">${rows.map(r=>`<article class="entry"><div class="row spread"><b>${E(r.business)} · ${lid(r.lead_id)}</b>${pill(r.status)}</div>
  <p>${E(r.sender)} · ${E(employeeCode(r.actor_id))} · ${E(fmt(r.created_at))} · ${E(r.priority)}</p><p>${E(r.reason)}</p>
  ${r.decision_note?`<p>${E(r.decision_note)}</p>`:''}${button('Open lead','lead:'+r.lead_id)}
  ${r.status==='PENDING'&&(r.target_id===me.id||me.role==='ADMIN')?`<form data-form="handoffdecision:${r.id}"><div class="fields">${select('decision','Decision',[{value:'',label:'Choose decision'},'REVIEWED','RETURNED'],'',true)}${textArea('note','Decision note','',true)}</div><button class="primary">Save decision</button></form>`:''}</article>`).join('')||'<p class="muted">No handoffs yet.</p>'}</section>`);
}
let contactPreview=null;
function importPage(){
 recordRoute({kind:'page',key:'importsheet'});page='importsheet';contactPreview=null;
 layout(title('Import contact sheet','Preview, map columns and distribute contacts to your team.',button('Back','nav:datasheet'))+
  `<section class="card"><h2>1. Choose a file</h2><p>CSV, TSV, TXT, Excel XLSX or text-based PDF · up to 2 MB and 500 contacts. Scanned PDFs need OCR or a CSV export first.</p>
  <form data-import-preview><label>Contact file<input type="file" name="file" accept=".csv,.tsv,.txt,.xlsx,.pdf" required></label><div class="actions"><button class="primary">Preview file</button></div></form><div data-import-result></div></section>`);
}
const importFields=[['business','Business / customer name'],['phone','Phone number'],['contact','Contact person'],['email','Email'],['city','City / address'],['industry','Industry'],['source','Source'],['website','Website'],['requirement','Requirements / notes'],['budget','Budget'],['tags','Tags']];
async function fileBase64(file){
 const bytes=new Uint8Array(await file.arrayBuffer());let text='';
 for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(text);
}
async function showImportPreview(root,file){
 if(file.size>2*1024*1024)throw new Error('File must be 2 MB or smaller');
 const data=await api('/contacts/import-preview','POST',{name:file.name,base64:await fileBase64(file)});
 const owners=(isHigh()||me.role==='TL')?(await api('/users')).filter(u=>u.role==='ASSOCIATE'&&u.active):[];
 const importTeams=me.role==='ADMIN'?(await api('/teams')):[];
 if(!root.isConnected)return;
 contactPreview={...data,name:file.name};
 root.innerHTML=`<h2>2. Review and map</h2><p>${E(data.rows.length)} rows detected. Match the name and phone columns before importing.</p>
 <form data-import-confirm><div class="fields">${importFields.map(([key,label])=>select('map_'+key,label,[{value:'-1',label:'Do not import'},...data.headers.map((h,i)=>({value:String(i),label:h}))],String(data.mapping[key]??-1),['business','phone'].includes(key))).join('')}
 ${checked('extras','Preserve unmapped columns in notes',true)}
 </div><details class="entry-extra"><summary>Preview first 10 rows</summary><div class="table-wrap">${table(data.headers,data.rows.slice(0,10).map(r=>r.map(E)))}</div></details>
 ${owners.length?`<h3>3. Assign contacts</h3><p class="muted">Select associates to balance contacts by current workload. Leave empty for unassigned team records.</p><div class="checkgrid">${owners.map(u=>`<label class="check"><input type="checkbox" name="owner" value="${E(u.id)}">${E(u.name)} · ${E(employeeCode(u.id))} · Team ${E(u.team_id||'—')}</label>`).join('')}</div>`:me.role==='ASSOCIATE'?'<p class="muted">Imported contacts are assigned to your account.</p>':'<p class="muted">No active associates available to assign. Contacts will remain unassigned in your team.</p>'}
 ${me.role==='ADMIN'?`<label>Team for unassigned contacts<select name="team_id"><option value="">Choose a team</option>${importTeams.map(t=>`<option value="${E(t.id)}">${E(t.name)}</option>`).join('')}</select></label>`:''}
 ${checked('eligible','Contact sources and commercial calling eligibility have been verified')}
 <div class="actions"><button class="primary">Import reviewed contacts</button></div></form>`;
}
app.addEventListener('submit',async e=>{
 const preview=e.target.closest('form[data-import-preview]'),confirm=e.target.closest('form[data-import-confirm]');
 if(!preview&&!confirm)return;e.preventDefault();
 const f=preview||confirm,btn=f.querySelector('button');if(btn)btn.disabled=true;
 try{
  if(preview){const file=f.elements.file.files[0];if(!file)return;await showImportPreview(f.parentElement.querySelector('[data-import-result]'),file)}
  else{
   if(!contactPreview)throw new Error('Preview the file again.');
   const mapping=Object.fromEntries(importFields.map(([key])=>[key,Number(f.elements['map_'+key].value)]));
   if(mapping.business<0||mapping.phone<0||mapping.business===mapping.phone)throw new Error('Choose different name and phone columns.');
   const used=new Set(Object.values(mapping).filter(n=>n>=0));
   const rows=contactPreview.rows.map(row=>{
    const result=Object.fromEntries(Object.entries(mapping).filter(([,i])=>i>=0).map(([k,i])=>[k,row[i]||'']));
    if(f.elements.extras.checked){const extra=contactPreview.headers.flatMap((h,i)=>!used.has(i)&&row[i]?[h+': '+row[i]]:[]);result.requirement=[result.requirement,...extra].filter(Boolean).join('\n').slice(0,3000)}
    return result;
   });
   const owner_ids=[...f.querySelectorAll('[name=owner]:checked')].map(x=>Number(x.value));
   const r=await api('/contacts/import','POST',{rows,owner_ids,team_id:Number(f.elements.team_id?.value)||null,eligible:f.elements.eligible.checked,sheet_name:contactPreview.name});
   contactPreview=null;
   f.parentElement.innerHTML=`<h2>Import completed</h2><p>${E(r.added)} added · ${E(r.assigned)} assigned.</p><p>Sheet tag · ${E(r.batch_tag)}</p>${r.errors.map(x=>`<p>Row ${E(x.row)} · ${E(x.error)}</p>`).join('')}${button('View imported contacts','importbatch:'+r.batch_tag)}`;
  }
 }catch(err){notify(err.message,'bad')}finally{if(btn)btn.disabled=false}
});
function parseCSV(text){let rows=[],row=[],cell='',quoted=false;text=text.replace(/^\uFEFF/,'');for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++}else if(c==='"')quoted=false;else cell+=c}else if(c==='"'&&!cell)quoted=true;else if(c===','){row.push(cell);cell=''}else if(c==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell=''}else cell+=c}if(quoted)throw new Error('Unclosed CSV quote');if(cell||row.length){row.push(cell.replace(/\r$/,''));rows.push(row)}const keys=(rows.shift()||[]).map(x=>x.trim().toLowerCase());if(!keys.includes('business')||!keys.includes('phone'))throw new Error('CSV requires business and phone headers');return rows.filter(r=>r.some(x=>x.trim())).map(r=>Object.fromEntries(keys.map((k,i)=>[k,r[i]||''])))}
async function calls(liveRoot=null){const isAudit=page==='audits';const d=await api('/calls?'+new URLSearchParams({...callFilters,offset:callOffset,...((isAudit||pending)?{pending:'1'}:{})}));layout(title(isAudit?'Audit queue':'Conversation history',isAudit?'Completed calls awaiting quality review.':'Saved conversations and historical call records.',button('Refresh','nav:'+page))+`<section class="card"><form data-form="callfilter" class="filter"><select name="outcome">${opts([{value:'',label:'All outcomes'},...outcomes],callFilters.outcome)}</select><input name="tag" placeholder="Call / audit tag" value="${E(callFilters.tag)}"><button>Filter</button></form><div data-live-list>${table(['Call','Business','Associate','Outcome','Duration','Recording','Audit',''],d.rows.map(c=>[cid(c.id),E(c.business),E(c.agent),pill(c.outcome||c.phase),c.duration==null?'—':E(c.duration+' s'),E(c.recording_name?'Attached':c.provider_recording?'Provider':'—'),E(c.audit_score==null?'—':c.audit_score+'/100'),button('Open','call:'+c.id)]))}<div class="pagination"><small>${d.total} calls</small>${callOffset?button('Previous','callprev'):''}${callOffset+50<d.total?button('Next','callnext'):''}</div></div></section>`,liveRoot)}
async function call(id){recordRoute({kind:'call',id});page='call-detail';const c=await api('/calls/'+id),ai=c.phase==='DONE'?await api('/insights/'+id).catch(()=>null):null,own=c.agent_id===me.id,active=c.phase==='OPEN';let left='',right='';if(active&&own){left=`<section class="card"><div class="workspace-head"><div><small>ACTIVE WORKSPACE</small><h2>Call workspace</h2></div><span class="elapsed" data-start="${E(c.started_at)}">—</span></div><p><b>${E(c.lead.phone)}</b>${contactActions(c.lead,true)} · ${E(c.mode)} · <span ${c.mode==='EXOTEL'?`data-call-status="${E(id)}"`: ''}>${E(c.provider_status||'Manual')}</span></p>${c.mode==='EXOTEL'?button('Sync provider status','sync:'+id):''}<p class="muted">Started ${E(fmt(c.started_at))}. Enter live notes, then complete disposition after the call.</p><div class="notice"><b>Call checklist</b> · Confirm customer requirement, capture both voices and schedule the next action. A completed disposition unlocks the next call.</div><form data-form="notes:${id}"><div class="fields">${textArea('customer_voice','Customer voice — live notes',c.customer_voice)}${textArea('associate_voice','Associate voice — live notes',c.associate_voice)}${textArea('remarks','Remarks',c.remarks)}</div><div class="actions"><button>Save live notes</button></div></form></section><section class="card"><h2>Customer details during call</h2><form data-form="quicklead:${c.lead_id}"><div class="fields">${field('contact','Contact name',c.lead.contact)}${field('email','Email',c.lead.email,'email')}${field('city','City',c.lead.city)}${field('budget','Budget',c.lead.budget)}${textArea('requirement','Requirement',c.lead.requirement)}</div><div class="actions"><button>Save customer details</button></div></form></section><section class="card"><h2>Mandatory disposition</h2><form data-form="disposition:${id}"><div class="fields">${select('outcome','Call outcome',outcomes,c.outcome||'CONNECTED',true)}${select('classification','Lead classification',[{value:'',label:'Select classification'},...statuses.filter(s=>!['NEW','SALE','DNC'].includes(s))],c.classification||'',false)}${textArea('customer_voice','Customer voice (connected calls)',c.customer_voice)}${textArea('associate_voice','Associate voice (connected calls)',c.associate_voice)}${textArea('remarks','Remarks (required for unsuccessful calls)',c.remarks)}${field('tags','Tags, comma separated',arr(c.tags).join(', '))}<div class="wide tag-options"><small>Quick tags · click to add or remove</small>${tagRow(configuredTags||[...SERVICE_TAGS,...CALL_TAGS],arr(c.tags))}<p class="muted">The classification is automatically saved as a tag; notes remain your own words.</p></div>${field('follow_up','Next follow-up',local(c.follow_up), 'datetime-local')}${field('duration','Actual talk time (seconds)',c.duration??0,'number',true)}${c.provider_status==='unknown'?checked('provider_checked','I verified the provider dashboard and the call has ended.'):''}</div><div class="actions"><span class="muted" data-save-state>Draft not yet changed</span><button type="button" data-action="savedraft:${id}">Save draft</button><button class="primary">Complete call & unlock next</button></div></form></section>`}else{left=`<section class="card"><h2>Call disposition</h2><div class="row">${pill(c.outcome||c.phase)}${c.classification?pill(c.classification):''}<small>${E(c.duration==null?'':c.duration+' seconds')}</small></div><h3>Customer voice</h3><div class="textblock">${E(c.customer_voice||'—')}</div><h3>Associate voice</h3><div class="textblock">${E(c.associate_voice||'—')}</div><h3>Remarks</h3><div class="textblock">${E(c.remarks||'—')}</div><div>${arr(c.tags).map(t=>`<span class="tag">${E(t)}</span>`).join('')}</div><p>Follow-up: ${E(fmt(c.follow_up))}</p></section>`}
right=`<section class="card"><h2>Call recording</h2>${c.recording_name?`<audio controls preload="none" src="/api/calls/${id}/recording"></audio><div class="actions">${button('Load recording for playback','loadrecording:'+id)}</div><small>${E(c.recording_name)}</small>`:c.provider_recording?'<p>Provider recording available. Attach the downloaded, consented audio for private playback.</p>':'<p class="muted">No recording attached.</p>'}${own&&c.record_consent&&!c.recording_name?`<form data-form="recording:${id}"><label>Choose recording from your phone (max 12 MB)<input type="file" name="file" accept="audio/*,.m4a,.amr,.3gp,.wav,.mp3" required></label><div class="actions"><button>Upload recording to server</button><span data-upload-status role="status"></span></div></form>`:''}${c.mode==='EXOTEL'&&c.provider_sid?`<div class="actions">${button('Refresh provider record','sync:'+id)}</div>`:''}<p class="muted">Recording consent: ${c.record_consent?'documented':'not documented'}</p></section>${transcriptCard(c,own,active)}<section class="card"><h2>Quality audit</h2>${c.audits.map(a=>`<div class="entry"><b>${E(a.total)}/100 · ${E(a.auditor)}</b><br><small>${E(fmt(a.created_at))}</small><div>${E(a.remarks)}</div><div>${arr(a.quality_tags).map(t=>`<span class="tag">${E(t)}</span>`).join('')}</div></div>`).join('')||'<p class="muted">No audits yet.</p>'}${canAudit()&&!own&&!active?`<form data-form="audit:${id}"><div class="scoregrid">${Object.entries(scoreMax).map(([k,max])=>`<label>${E(human(k))} / ${max}<input name="${k}" type="number" min="0" max="${max}" required></label>`).join('')}</div>${textArea('remarks','Audit remarks','',true)}${field('quality_tags','Quality tags, comma separated')}<div class="actions"><button class="primary">Submit audit</button></div></form>`:''}</section><section class="card"><h2>Comments & mentions</h2>${c.comments.map(x=>`<div class="entry"><b>${E(x.author)}</b> <small>${E(fmt(x.created_at))}${x.at_second==null?'':' · '+E(x.at_second)+'s'}</small><div>${E(x.body)}</div></div>`).join('')||'<p class="muted">No comments.</p>'}<form data-form="comment:${id}">${textArea('body','Comment (mention @username)','',true)}${field('at_second','Recording timestamp (seconds)','','number')}<div class="actions"><button>Post comment</button></div></form><small>Team usernames: ${users.map(x=>'@'+E(x.username)).join(', ')}</small></section>`;if(ai){const v=ai.insight?.content;right+=`<section class="card"><h2>AI-assisted call review</h2><p class="muted">Suggestions only. Verify against the original call and notes; no automatic scoring or classification.</p>${ai.insight?.status==='DONE'?`<p>${E(v.summary)}</p><p>Suggested stage: ${pill(v.suggested_classification)}</p><p>Objections: ${E(v.objections.join(' · ')||'None identified')}</p><p>Review points: ${E(v.quality_review_points.join(' · ')||'None identified')}</p><p>Next action: ${E(v.next_action||'—')}</p><p>Evidence: ${E(v.evidence.join(' · '))}</p>`:ai.enabled?`<form data-form="insights:${id}">${checked('authorized','I am authorized to send these conversation notes and any consented transcript for AI processing.')}<button class="primary">Generate review</button></form><small>${E(ai.insight?.status||'Not requested')}</small>`:'<p>AI review is not configured.</p>'}</section>`;}layout(title(c.lead.business,cid(c.id)+' · '+fmt(c.started_at),button('Lead','lead:'+c.lead_id)+button('Call history','nav:calls'))+`<div class="grid2"><div>${c.campaign?callOps({...c,speaker_review:null},own,true):''}${left}</div><div>${right}${callOps({...c,campaign:null},own,active)}</div></div>`)}
let lastInvitation=null;
async function team(){
 const statusRows=await api('/admin/onboarding').catch(()=>[]);
 const status=new Map(statusRows.map(r=>[r.id,r]));
 const label=u=>{const r=status.get(u.id);if(!u.active)return 'Disabled';if(r?.first_login)return 'Signed in';return ({ACCEPTED:'Invite accepted by email provider',QUEUED:'Invite queued',SENDING:'Sending invite',FAILED:'Invite failed',UNCERTAIN:'Check email provider',CANCELLED:'Invite cancelled'})[r?.invitation_status]||'No invitation recorded'};
 const managerOnboarding=me.role==='MANAGER';
 const teamOptions=[{value:'',label:'Select team'},...teams.map(t=>({value:t.id,label:t.name}))];
 layout(title('Team & users',managerOnboarding?'Onboard associates to your team. You are their reporting manager.':'Invite an employee in a few steps.')+
 `${lastInvitation?`<section class="card" role="status"><h2>Account created</h2><p>Username <b>${E(lastInvitation.username)}</b></p><p>${lastInvitation.accepted?'Invitation accepted by the email provider. Confirm receipt with the employee.':'Invitation was not confirmed. Check Email operations before resending.'}</p>${button('Dismiss','dismissinvite')}</section>`:''}
 <div class="grid2"><section class="card"><h2>Invite employee</h2><p class="muted">Enter their details. BI Sales creates a username and emails a secure password setup link.</p>
 <form data-form="newinvite"><div class="fields">
 ${field('name','Full name','','text',true)}${field('email','Work email','','email',true)}
 ${managerOnboarding?'<input type="hidden" name="role" value="ASSOCIATE"><input type="hidden" name="team_id" value="'+E(me.team_id)+'"><input type="hidden" name="manager_id" value="'+E(me.id)+'"><p class="wide muted">Reporting manager: '+E(me.name)+' · '+E(employeeCode(me.id))+' (assigned automatically)</p>'+select('tl_id','Team leader',reportingOptions('ASSOCIATE',me.team_id).tl,'',true):select('role','Role',['ASSOCIATE','TL','AUDITOR','MANAGER','ADMIN'],'ASSOCIATE',true)+select('team_id','Team',teamOptions,teams.length===1?teams[0].id:'',false)+'<div class="fields wide" data-reporting-fields>'+reportingFields(teams.length===1?teams[0].id:'','ASSOCIATE')+'</div>'}
 </div><p class="muted">Managers, associates, team leads and auditors need a team.</p><div class="actions"><button class="primary">Create and send invitation</button></div></form></section>
 ${managerOnboarding?'':`<section class="card"><h2>Teams</h2><form data-form="newteam">${field('name','Team name','','text',true)}<div class="actions"><button>Create team</button></div></form>
 ${teams.map(t=>`<div class="entry">${E(t.name)}</div>`).join('')||'<p class="muted">Create a team before inviting an associate.</p>'}</section>`}</div>
 <section class="card"><h2>Employee accounts</h2>${table(['Name','Username','Role','Team','Email','Onboarding',''],users.filter(u=>!managerOnboarding||u.role==='ASSOCIATE').map(u=>[E(employeeCode(u.id))+' · '+E(u.name),E(u.username),E(human(u.role)),E(teams.find(t=>t.id===u.team_id)?.name||'—'),E(u.email||'—'),E(label(u)),button('View profile','employeeprofile:'+u.id)+(managerOnboarding?'':button('Edit email','useremail:'+u.id)+(u.id===me.id?'':button('Reporting line','editreport:'+u.id)+button('Change team','userteam:'+u.id)+button(u.active?'Disable':'Enable','toggleuser:'+u.id)+button('Reset password','resetuser:'+u.id)+(u.active&&u.email?button('Send setup link','inviteuser:'+u.id):'')))]))}</section>
 ${managerOnboarding?`<details class="card"><summary>Create account with temporary password</summary><form data-form="newuser"><div class="fields">
 ${field('name','Full name','','text',true)}${field('username','Username','','text',true)}${field('email','Email','','email')}
 ${field('password','Temporary password (12+)','','password',true)}
 <input type="hidden" name="role" value="ASSOCIATE"><input type="hidden" name="team_id" value="${E(me.team_id)}"><input type="hidden" name="manager_id" value="${E(me.id)}">
 ${select('tl_id','Team leader',reportingOptions('ASSOCIATE',me.team_id).tl,'',true)}
 </div><div class="actions"><button class="primary">Create associate account</button></div></form></details>`:`<details class="card"><summary>Advanced manual account creation</summary><form data-form="newuser"><div class="fields">
 ${field('name','Full name','','text',true)}${field('username','Username','','text',true)}${field('email','Email','','email')}
 ${field('password','Temporary password (12+)','','password',true)}${field('phone','Phone','','tel')}
 ${select('role','Role',['ASSOCIATE','TL','AUDITOR','MANAGER','ADMIN'],'ASSOCIATE',true)}${select('team_id','Team',teamOptions,'')}<div class="fields wide" data-reporting-fields>${reportingFields('','ASSOCIATE')}</div>
 </div><div class="actions"><button>Create manual account</button></div></form></details>`}`);
}

async function notifications(liveRoot=null){const rows=await api('/notifications');layout(title('Notifications','Call mentions, performance alerts and audit feedback.',button('Send test alert','testnotification','primary')+button('Enable browser alerts','enablealerts')+button('Mark all read','readnotifications'))+`<section class="card" data-live-list>${rows.map(n=>`<div class="entry row spread"><div><b>${E(n.message)}</b> ${n.seen?'':'<span class="pill WARM">New</span>'}<br><small>${E(fmt(n.created_at))}</small></div>${n.call_id?button('Open call','call:'+n.call_id):n.kind==='WORK_REPLY'?button('Team workspace','nav:teamspace'):n.kind==='FOLLOW_UP'?button('Follow-ups','nav:reminders'):n.kind==='ALLOCATION'?button('My records','nav:datasheet'):['AUDIT','COACHING','INCENTIVE'].includes(n.kind)?button('My score','nav:scores'):['SALE','PAYOUT','COMMISSION'].includes(n.kind)?button('Revenue','nav:revenue'):n.kind==='PRODUCTIVITY_SUMMARY'?button('My productivity','nav:productivity'):n.kind==='TEST'?'':/handoff|submitted customer data|forwarded for your review/i.test(n.message)?button(isHigh()||me.role==='TL'?'Lead handoffs':'My records',isHigh()||me.role==='TL'?'nav:handoffs':'nav:datasheet'):/follow.up|callback/i.test(n.message)?button('Follow-ups','nav:reminders'):button('Daily activity','nav:workday')}</div>`).join('')||'<div class="empty">No notifications.</div>'}</section>`,liveRoot)}
async function integrationPage(){
 page='integrations';
 const [d,j]=await Promise.all([api('/admin/integration-readiness'),api('/admin/job-history')]);
 layout(title('Integration checklist','Admin diagnostics · '+fmt(d.checkedAt),button('Back to settings','nav:settings')+button('Refresh checks','nav:integrations','primary'))+
 `<section class="card"><h2>Readiness</h2><p>Configuration checks do not confirm delivery or provider connectivity. Complete the verification steps for each integration.</p><dl class="readiness-key"><dt>Working</dt><dd>answered this request</dd><dt>Unverified</dt><dd>configured, delivery not yet proven</dd><dt>Configured</dt><dd>partly set up, a required piece is missing</dd><dt>Failed</dt><dd>a check reported an error</dd><dt>Disabled</dt><dd>intentionally off or not configured</dd></dl></section>
 <div class="grid2">${d.checks.map(c=>`<section class="card"><div class="row spread"><h2>${E(c.label)}</h2><span class="pill ${E(String(c.state).toUpperCase())}">${E(({working:'Working',unverified:'Unverified',configured:'Configured',failed:'Failed',disabled:'Disabled'})[c.state]||c.state)}</span></div><p>${E(c.detail)}</p><p class="muted">${E(c.action)}</p>${c.id==='brevo'?button('Open email operations','nav:email'):''}</section>`).join('')}</div>
 <section class="card"><h2>Scheduled job history</h2><p class="muted">Authenticated scheduled endpoint and manual runs are recorded separately. A finished run does not confirm provider delivery.</p>${table(['Job','Source','Status','Started','Result'],j.runs.map(r=>[E(r.name),E(human(r.source)),pill(r.status),E(fmt(r.started_at)),E(Object.entries(r.result||{}).map(([k,v])=>k+': '+v).join(' · ')||'—')]))}</section>
 <section class="card"><h2>Email queue</h2>${table(['Status','Messages'],Object.entries(d.emailQueue).map(([k,v])=>[E(k),E(v)]))}<small>Provider acceptance does not confirm delivery.</small></section>`);
}
function settings(){
 layout(title('Settings','Account preferences and security.',me.role==='ADMIN'?button('Integration checklist','nav:integrations','primary'):'')+
 `<div class="grid2"><section class="card"><h2>Change password</h2><form data-form="password">${field('old','Current password','','password',true)}${field('password','New password (12+ characters)','','password',true)}<div class="actions"><button class="primary">Change password</button></div></form></section>
 <section class="card"><h2>Notifications</h2><p class="muted">Choose how you receive workspace alerts.</p><div data-notification-settings>Loading notification settings…</div></section></div>
 ${me.role==='ADMIN'?'<section class="card" data-system-incidents><h2>System incidents</h2><p>Loading diagnostics…</p></section>':''}`);
 notificationSettings();if(me.role==='ADMIN')incidentPanel();
}
let soundEnabled=false,soundOwner=null,audioContext=null;
function playNotificationTone(){
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return false;
  audioContext||=new Audio();if(audioContext.state==='suspended')return false;
  const t=audioContext.currentTime;
  [660,880].forEach((hz,i)=>{const o=audioContext.createOscillator(),g=audioContext.createGain();o.type='sine';o.frequency.value=hz;g.gain.setValueAtTime(0,t+i*.13);g.gain.linearRampToValueAtTime(.065,t+i*.13+.015);g.gain.exponentialRampToValueAtTime(.001,t+i*.13+.18);o.connect(g);g.connect(audioContext.destination);o.start(t+i*.13);o.stop(t+i*.13+.19)});return true;
 }catch{return false}
}
async function unlockTone(){
 try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return false;audioContext||=new Audio();await audioContext.resume();return audioContext.state==='running'}catch{return false}
}
async function notificationSettings(){
 const root=app.querySelector('[data-notification-settings]');if(!root)return;
 try{
  const [pref,push]=await Promise.all([api('/notification-preferences'),api('/push/config')]);
  if(!root.isConnected)return;soundEnabled=pref.sound_enabled;soundOwner=me.id;
  root.innerHTML=`<div class="setting-row"><div><b>Notification tone</b><p class="muted">Play a short sound for new alerts while BI Sales is open. Your browser may require a click after sign-in.</p></div><div class="actions">${button(soundEnabled?'Turn sound off':'Turn sound on','togglesound')}${button('Preview tone','previewtone')}</div></div>
  <div class="setting-row"><div><b>Background alerts</b><p class="muted">${push.enabled?'Web Push is configured. Enable it for this browser.':'Web Push is not configured on the server. An administrator must configure VAPID keys and the push job.'}</p></div><div class="actions">${push.enabled?button('Enable on this device','enablepush'):''}${button('Disable on this device','disablepush')}</div></div>`;
 }catch{if(root.isConnected)root.textContent='Notification settings are currently unavailable.'}
}
async function incidentPanel(){
 const root=app.querySelector('[data-system-incidents]');if(!root)return;
 try{const rows=await api('/system-incidents');if(!root.isConnected)return;
 root.innerHTML=`<h2>System incidents</h2><p class="muted">Administrator-only operational details.</p>${rows.map(r=>`<div class="entry row spread"><div><b>${E(r.reference)}</b> · ${E(r.method)} ${E(r.path)}<br><small>${E(r.code)} · ${E(fmt(r.last_seen))} · ${E(r.occurrences)} occurrence(s)</small></div>${r.acknowledged_at?'Acknowledged':button('Acknowledge','incidentack:'+r.reference)}</div>`).join('')||'<p>No incidents recorded.</p>'}`;
 }catch{if(root.isConnected)root.innerHTML='<h2>System incidents</h2><p>Diagnostics currently unavailable.</p>'}
}
let reportPeriod='month';const money=p=>p==null?'—':new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(p/100);
async function reports(){const d=await api('/reports?period='+reportPeriod);const sums=k=>d.associates.reduce((n,a)=>n+(a[k]||0),0);const target=(isHigh()||me.role==='TL')?`<section class="card"><h2>Monthly targets & commission policy</h2><form data-form="target"><div class="fields">${select('agent_id','Associate',users.filter(u=>u.role==='ASSOCIATE'&&u.active).map(u=>({value:u.id,label:u.name})),null,true)}${field('month','Month',d.month,'month',true)}${field('call_target','Call target',0,'number',true)}${field('sale_target','Sale target',0,'number',true)}${field('revenue','Revenue target (₹)',0,'number',true)}${field('rate','Default commission %',10,'number',true)}</div><div class="actions"><button class="primary">Save target</button></div></form><small>Commission on each verified sale is separately approved. Monthly targets are shown for context in all periods.</small></section>`:'';layout(title('Performance reports','Verified sales and call activity • India Standard Time',`<a class="btn" href="/api/reports?format=csv&period=${E(reportPeriod)}">Export CSV</a>`)+`<section class="card"><form data-form="reportperiod" class="row">${select('period','Period',[{value:'day',label:'Today'},{value:'week',label:'This week'},{value:'month',label:'This month'}],reportPeriod)}<button>Apply</button></form></section><div class="metrics report-metrics">${[['Calls',sums('calls')],['Connected',sums('connected')],['Verified sales',sums('sales')],['Project value',money(sums('revenue_paise'))],['Commission estimate',money(sums('commission_paise'))]].map(([k,v])=>`<div class="metric"><small>${E(k)}</small><strong>${E(v)}</strong></div>`).join('')}</div><section class="card"><h2>Associate performance</h2>${table(['Associate','Calls / monthly target','Connected','Completed','Recorded duration (s)','Audited calls','Latest QA avg','Sales / monthly target','Project value','Commission estimate'],d.associates.map(r=>[E(r.name),E(r.calls+' / '+(r.call_target??'—')),E(r.connected),E(r.completed),E(r.duration_seconds),E(r.audited_calls),E(r.quality??'—'),E(r.sales+' / '+(r.sale_target??'—')),E(money(r.revenue_paise)),E(money(r.commission_paise))]))}<small>Verified project value is not cash collected. Commission is an estimate, not a payout statement.</small></section>${canAudit()?`<section class="card"><h2>Auditor productivity</h2>${table(['Reviewer','Audits','Unique calls','Average score'],d.auditors.map(r=>[E(r.name),E(r.audits),E(r.unique_calls),E(r.quality)]))}</section>`:''}${target}`)}
async function allocation(){const d=await api('/leads?limit=200');const rows=d.rows.filter(l=>!l.dnc&&!['SALE','SALE_PENDING','LOST'].includes(l.status));layout(title('Lead allocation','Balance selected leads across active associates.')+`<section class="card"><form data-form="allocate"><h2>1. Choose associates</h2><div class="checkgrid">${users.filter(u=>u.role==='ASSOCIATE'&&u.active).map(u=>`<label class="check"><input type="checkbox" name="owner_id" value="${E(u.id)}">${E(u.name)}</label>`).join('')||'<p>No active associates.</p>'}</div><h2>2. Choose leads</h2><p class="muted">Up to 200 recently updated accessible leads. Active calls, completed sales and blocked contacts are protected. Existing leads may be reassigned.</p>${table(['Select','Lead','Business','Status','Current owner'],rows.map(l=>[`<input aria-label="Select ${E(l.business)}" type="checkbox" name="lead_id" value="${E(l.id)}">`,lid(l.id),E(l.business),pill(l.status),E(l.owner_name||'Unassigned')]))}<div class="actions"><button class="primary">Distribute selected leads</button></div></form></section>`)}
async function reminders(liveRoot=null){
 const [due,scheduled]=await Promise.all([api('/reminders'),api('/follow-ups')]);
 layout(title('Follow-ups','Scheduled meetings and callbacks · India Standard Time',button('Refresh','nav:reminders'))+
  `<section class="card" data-live-list><h2>Scheduled follow-ups</h2>${scheduled.map(r=>`<div class="entry row spread"><div><b>${E(r.business)}</b><br><small>${E(fmt(r.due_at))} · ${E(r.owner_name||'Unassigned')} ${r.owner_id?'· '+E(employeeCode(r.owner_id)):''}</small></div>${button('Open lead','lead:'+r.lead_id)}</div>`).join('')||'<p class="muted">No scheduled follow-ups.</p>'}</section>
  <section class="card"><h2>Due reminders</h2>${due.map(r=>`<div class="entry row spread"><div><b>${E(r.business)}</b><br><small>Due ${E(fmt(r.due_at))}</small></div><div class="row">${button('Open lead','lead:'+r.lead_id)}${r.seen?'':button('Mark read','reminderread:'+r.id)}</div></div>`).join('')||'<p class="muted">No due reminders.</p>'}</section>`,liveRoot);
}
async function salePage(id){const l=await api('/leads/'+id);const d=await api('/reports?period=month');const t=d.associates.find(a=>a.id===l.owner_id);layout(title('Verify sale',l.business,button('Back','lead:'+id))+`<section class="card"><p>Approve project value only after checking the commercial agreement and required payment/reference. This does not initiate a payout.</p><form data-form="sale:${E(id)}"><div class="fields">${field('amount','Approved project value (₹)','','number',true)}${field('rate','Approved commission %',t?.rate_bps==null?10:t.rate_bps/100,'number',true)}${textArea('reference','Agreement / payment reference','',true)}</div><div class="actions"><button class="primary">Approve and record sale</button></div></form></section>`)}
function transcriptCard(c,own,active){const t=c.transcript;return `<section class="card"><h2>AI transcript</h2><p class="muted">Machine transcript, not verified notes. Speaker identity must be confirmed by a reviewer.</p>${t?`<div class="row">${pill(t.status)}${['QUEUED','RUNNING'].includes(t.status)?button('Refresh','call:'+c.id):''}</div>${t.error?`<p>${E(t.error)}</p>`:''}${arr(t.segments).map(x=>`<div class="entry"><b>${E(x.speaker)}</b> <small>${x.start==null?'':E(x.start+'s')}</small><div>${E(x.text)}</div></div>`).join('')}`:'<p>No transcript requested.</p>'}${!active&&c.recording_name&&c.record_consent&&(own||canAudit())&&(!t||t.status==='FAILED')?me.transcription?`<form data-form="transcript:${c.id}">${checked('authorized','Customer and associate have authorized external AI processing of this recording.')}<div class="actions"><button>Queue transcription</button></div></form>`:'<p class="muted">Transcription provider not configured.</p>':''}</section>`}
setInterval(async()=>{const el=document.querySelector('[data-call-status]');if(!el)return;try{const r=await api('/calls/'+el.dataset.callStatus+'/status');if(el.isConnected)el.textContent=(r.provider_status||'Unknown')+(r.recording_name?' · Recording ready':'')+(r.sync?.error?' · Sync needs review':'')}catch{}},10000);
setInterval(()=>{for(const el of document.querySelectorAll('[data-start]')){const n=Math.max(0,Math.floor((Date.now()-Date.parse(el.dataset.start))/1000));el.textContent=String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')}},1000);
app.addEventListener('input',e=>{const f=e.target.closest('form[data-form^="notes:"]');if(!f||!['customer_voice','associate_voice','remarks'].includes(e.target.name))return;const id=f.dataset.form.split(':')[1];const d=app.querySelector('form[data-form="disposition:'+id+'"]');if(d)d.elements[e.target.name].value=e.target.value});
app.addEventListener('click',async e=>{const el=e.target.closest('[data-action]');if(!el)return;const [a,id]=el.dataset.action.split(':');try{if(entryDirty&&['nav','entrymode','entrynew','entrylead','lead','call','logout','newlead'].includes(a)&&!await confirmEntryLeave())return;if(a==='employeeprofile'){await employeeProfile(Number(id));return}else if(a==='openchat'){teamChatId=Number(id);await go('teamchat');return}else if(a==='testnotification'){const r=await api('/notifications/test','POST',{});await notifications();updateUnread((await api('/notifications/count')).unread);notify(r.created?'Test alert added to your inbox.':'A test alert was already sent this minute.');return}else if(a==='forward'){await forwardPage(id);return}else if(a==='workcomplete'){await api('/work-board/'+id+'/complete','POST',{});await refreshWorkBoard(true);notify('Assignment marked complete');return}else if(a==='workfile'){const f=await api('/work-board/'+id+'/file');const bytes=Uint8Array.from(atob(f.data),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));const link=document.createElement('a');link.href=url;link.download=f.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);return}else if(a==='togglesound'){const next=!soundEnabled;if(next&&!await unlockTone())throw new Error('Audio is unavailable in this browser.');await api('/notification-preferences','POST',{sound_enabled:next});soundEnabled=next;soundOwner=me.id;if(next)playNotificationTone();await notificationSettings();return}else if(a==='previewtone'){if(await unlockTone())playNotificationTone();else notify('Audio is unavailable in this browser.');return}else if(a==='incidentack'){await api('/system-incidents/'+id+'/acknowledge','POST',{});await incidentPanel();return}else if(a==='editreport'){await editReporting(id);return}else if(a==='actor'){const r=await api('/actor/'+id);await portalDialog(employeeCode(r.id),r.name+' · '+human(r.role));return}else if(a==='palette'){openPalette();return}else if(a==='opennav'){const d=app.querySelector('#workspace-menu');if(d&&!d.open)d.showModal();return}else if(a==='closenav'){app.querySelector('#workspace-menu')?.close();return}else if(a==='loadreview'){await loadClientReview(id);return}else if(a==='reviewpage'){reviewOffset=Math.max(0,reviewOffset+(id==='next'?50:-50));await clientReviewQueue();return}else if(a==='retryboot'){showLoading('Reconnecting','Checking your session…');try{await boot()}finally{hideLoading()}return}else if(a==='dismissinvite'){lastInvitation=null;await team();return}else if(a==='dismissonboarding'){await api('/onboarding/dismiss','POST',{});el.closest('.onboarding-guide')?.remove();return}else if(a==='openmenu'){const d=app.querySelector('#mobile-menu');if(d&&!d.open)d.showModal();return}else if(a==='closemenu'){app.querySelector('#mobile-menu')?.close();return}else if(a==='importbatch'){filters={q:'',status:'',tag:id,offset:0};await go('leads')}else if(a==='targetreviews'){await targetReviewPage()}else if(a==='prodstatus'){await api('/productivity/availability','POST',{status:id});await refreshPresence();await refreshProductivity();notify('Availability saved to server')}else if(a==='proddetail'){await productivityDetail(Number(id));}else if(a==='desksummary'){const f=el.closest('form');const b=formData(f);if(!b.outcome)throw new Error('Select the actual call outcome first.');if(!b.customer_voice&&!b.associate_voice&&!b.remarks)throw new Error('Enter conversation notes or the actual unsuccessful-call reason first.');const prefix=[human(b.outcome),b.classification?human(b.classification):''].filter(Boolean).join(' · ');const summary=[prefix,b.customer_voice?'Customer: '+b.customer_voice:'',b.associate_voice?'Associate: '+b.associate_voice:'',b.remarks?'Remarks: '+b.remarks:''].filter(Boolean).join(' | ');if(!await portalDialog('Use generated summary','Replace remarks with a structured summary of the information you entered?'))return;f.elements.remarks.value=summary;await saveDraft(f);notify('Summary saved to server')}else if(a==='pipelinepick'){pipelineStage=id;await pipeline()}else if(a==='deskstage'){await deskStage(id)}else if(a==='deskclear'){deskFilter='';app.querySelector('[data-desk-filter],[data-command-filter]').innerHTML='';await pollDesk()}else if(a==='deskclass'){const f=el.closest('form');if(f.elements.outcome.value!=='CONNECTED'){notify('Select Connected as the actual outcome first.');return}f.elements.classification.value=id;f.elements.classification.dispatchEvent(new Event('change',{bubbles:true}));for(const b of f.querySelectorAll('[data-action^="deskclass:"]'))b.classList.toggle('selected',b===el)}else if(a==='loadrecording'){el.disabled=true;try{await loadRecording(id,el)}finally{el.disabled=false}}else if(a==='daytag'){const t=await api('/workday?classification='+encodeURIComponent(id));layout(title(human(id)+' calls','Completed calls today · IST',button('Back','nav:workday'))+`<section class="card">${table(['Customer','Number','Outcome',''],t.recent.filter(c=>c.classification===id).map(c=>[E(c.business),E(c.phone),pill(c.outcome),button('Open','call:'+c.id)]))}</section>`)}else if(a==='providerrun'){const r=await api('/provider/run','POST',{});notify(r.error||(!r.enabled?'Provider not configured':r.processed?'Provider job processed':'No queued provider jobs'))}else if(a==='enablepush'){await enablePush()}else if(a==='disablepush'){await disablePush()}else if(a==='pushrun'){const r=await api('/push/run','POST',{});notify(r.enabled?'Push batch processed: '+r.processed:'Web Push not configured')}else if(a==='enablealerts'){await enableAlerts();if(page==='workday'){await flushDraft();await workday();refreshPresence()}else if(page==='notifications')await notifications();else {const notice=app.querySelector('.alert-permission');if('Notification'in window&&Notification.permission==='granted')notice?.remove()}}else if(a==='quicktag'){const f=el.closest('form');const t=f.elements.tags;const vals=t.value.split(',').map(x=>x.trim()).filter(Boolean);t.value=vals.includes(id)?vals.filter(x=>x!==id).join(', '):[...vals,id].join(', ');el.classList.toggle('selected',!vals.includes(id));el.setAttribute('aria-pressed',String(!vals.includes(id)));
 if(id==='Follow-up'){
  const date=f.elements.follow_up_ist||f.elements.follow_up;
  if(date){const selected=!vals.includes(id);date.required=selected||f.dataset.form.startsWith('leadtags:');if(selected){const details=date.closest('details');if(details)details.open=true;date.focus();}}
 }
 if(f.dataset.form.startsWith('disposition:'))await saveDraft(f)}else if(a==='savedraft'){await saveDraft(el.closest('form'));notify('Draft saved to server')}else if(a==='commdelivery'){const r=commCache.find(x=>x.id===Number(id));if(r){const result=await api('/communications/'+id+'/delivery','POST',{});await communicationPage(r.lead_id);notify('Provider status: '+result.status)}}else if(a==='emailtest'){const r=await api('/email/test','POST',{});await emailPage();notify(r.accepted?'Test accepted by Brevo':'Test not confirmed; review status')}else if(a==='emailrefresh'){const r=await api('/email/'+id+'/refresh','POST',{});await emailPage();notify('Provider status: '+r.status)}else if(a==='forgot'){recovery()}else if(a==='backlogin'){login()}else if(a==='emailrun'){const r=await api('/email/run','POST',{});await emailPage();notify(r.configured?`${r.accepted} accepted of ${r.processed} processed`:'Brevo not configured')}else if(a==='userteam'){const user=users.find(x=>x.id===Number(id));const team=await portalDialog('Change employee team','Existing sessions will be revoked.',{label:'Team',type:'select',value:user.team_id,options:teams.map(t=>({value:t.id,label:t.name}))});if(team!==null){await api('/users/'+id,'PATCH',{team_id:Number(team)});await go('team');notify('Team updated')}}else if(a==='useremail'){const user=users.find(x=>x.id===Number(id));const email=await portalDialog('Edit employee email','Used for account recovery and notifications.',{label:'Staff email',type:'email',value:user.email||''});if(email!==null){await api('/users/'+id,'PATCH',{email});await go('team');notify('Email updated')}}else if(a==='inviteuser'){if(await portalDialog('Send setup link','Send a secure one-time password setup link to this employee?')){const r=await api('/users/'+id,'PATCH',{invite:true});if(page==='team')await team();notify(r.email_accepted?'Invitation accepted by Brevo':'Check Email operations for invitation status')}}else if(a==='comm'){await communicationPage(id)}else if(a==='copynumber'){if(!navigator.clipboard)throw new Error('Clipboard unavailable; select and copy the number manually.');await navigator.clipboard.writeText(id);notify('Number copied')}else if(a==='copycomm'){const r=commCache.find(x=>x.id===Number(id));if(r){if(!navigator.clipboard)throw new Error('Clipboard unavailable; select and copy the message manually.');await navigator.clipboard.writeText(r.message);notify('Draft copied')}}else if(a==='stage'){filters={q:'',status:id,tag:'',offset:0};await go('leads')}else if(a==='sale'){await salePage(id)}else if(a==='reminderread'){await api('/reminders/read','POST',{id:Number(id)});await reminders()}else if(a==='showpassword'){const input=el.closest('form').elements.password;const show=input.type==='password';input.type=show?'text':'password';el.textContent=show?'Hide':'Show';el.setAttribute('aria-label',show?'Hide password':'Show password');el.setAttribute('aria-pressed',String(show));return}else if(a==='entrymode'){await entryPage(id);return}else if(a==='entrynew'){await entryPage('lead');return}else if(a==='sheettab'){sheetTab=id;sheetOffset=0;await dataSheet();return}else if(a==='sheetpage'){sheetOffset=Math.max(0,sheetOffset+(id==='next'?50:-50));await dataSheet();return}else if(a==='taglead'){await tagLead(id);return}else if(a==='entrylead'){await loadEntryLead(id);return}else if(a==='entrylookup'){const f=el.closest('form'),out=f.querySelector('[data-entry-lookup]');if(!f.elements.phone.reportValidity())return;const r=await api('/workday/lookup?phone='+encodeURIComponent(f.elements.phone.value));if(!r.lead){out.textContent='New customer number.';return}const l=await api('/leads/'+r.lead.id);const card=f.closest('[data-entry-card]');if(!card.querySelector('[name=remarks]').value||await portalDialog('Load existing customer','Replace the current form with saved customer details?')){entryDirty=false;card.outerHTML=entryComposer(l,card.dataset.entryMode||'lead');notify('Existing customer loaded')}return}else if(a==='backpage'){history.back();return}else if(a==='nav'){app.querySelector('#workspace-menu')?.close();await flushDraft();if(id==='calls'||id==='audits')callOffset=0;await go(id)}else if(a==='logout'){disconnectLive();await flushDraft();await api('/logout','POST',{});me=null;openCall=null;unreadCount=0;productivityDay='';login()}else if(a==='newlead')newLead();else if(a==='lead'){await flushDraft();await lead(id)}else if(a==='call'){await flushDraft();await call(id)}else if(a==='import')importPage();else if(a==='leadprev'||a==='leadnext'){filters.offset=Math.max(0,filters.offset+(a==='leadprev'?-50:50));await leads()}else if(a==='callprev'||a==='callnext'){callOffset=Math.max(0,callOffset+(a==='callprev'?-50:50));await calls()}else if(a==='sync'){const r=await api('/calls/'+id+'/sync','POST',{});await call(id);notify(r.warning||'Provider status refreshed')}else if(a==='dnc'||a==='approve'){if(!await portalDialog(a==='dnc'?'Block contact':'Approve sale',a==='dnc'?'Block future calls to this contact?':'Approve this sale?'))return;await api('/leads/'+id,'PATCH',a==='dnc'?{dnc:true}:{status:'SALE'});await lead(id);notify('Lead updated')}else if(a==='toggleuser'){const user=users.find(x=>x.id===Number(id));if(!await portalDialog((user.active?'Disable ':'Enable ')+user.name,'Change account access?'))return;await api('/users/'+id,'PATCH',{active:!user.active});await go('team');notify('User updated')}else if(a==='resetuser'){const password=await portalDialog('Reset employee password','Existing sessions will be revoked.',{label:'New temporary password (12+ characters)',type:'password',min:12});if(password===null)return;await api('/users/'+id,'PATCH',{password});notify('Password reset; existing sessions revoked')}else if(a==='readnotifications'){await api('/notifications/read','POST',{});updateUnread(0);await notifications()}}catch(e){notify(e.message,'bad')}});
app.addEventListener('submit',async e=>{const f=e.target.closest('form[data-form]');if(!f)return;e.preventDefault();const [a,id]=f.dataset.form.split(':');const b=formData(f);const btn=f.querySelector('button[type=submit],button:not([type])');if(btn)btn.disabled=true;try{if(a==='profilepref'){await api('/profile-preferences','POST',{preferred_name:b.preferred_name});await profilePreferencePanel();notify('Preferred name saved')}else if(a==='scorefilter'){scoreAgent=Number(b.agent_id)||me.id;scoreDay=b.day;await scorePage()}else if(a==='scoreproposal'){await api('/productivity/score-review','POST',{agent_id:Number(id),day:scoreDay||todayIST(),quality:Number(b.quality),reason:b.reason});await scorePage();notify('Correction sent for manager approval')}else if(a==='scoredecision'){await api('/productivity/score-review/'+id,'POST',{decision:e.submitter?.value,note:b.note});await scorePage();notify('Review decision saved')}else if(a==='workpost'){
 const file=f.elements.attachment.files[0];let attachment=null;if(file){if(file.size>2*1024*1024)throw new Error('Attachment must be at most 2 MB');const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));attachment={name:file.name,data:btoa(binary)}}
 await api('/work-board','POST',{team_id:teamChatId,audience:b.audience,recipient_id:b.recipient_id,body:b.body,tags:b.tags,due_at:b.due_ist?new Date(b.due_ist+':00+05:30').toISOString():null,file:attachment});f.reset();renderWorkComposer();await refreshWorkBoard(true);notify('Assignment posted')
 }else if(a==='handoffsend'){await api('/lead-handoffs','POST',{lead_id:Number(id),target_id:Number(b.target_id),reason:b.reason,priority:b.priority});await lead(Number(id));notify('Handoff sent for review')}else if(a==='handoffdecision'){await api('/lead-handoffs/'+id+'/decision','POST',b);await handoffInbox();notify('Handoff decision saved')}else if(a==='workreply'){await api('/work-board/'+id+'/reply','POST',b);f.reset();await refreshWorkBoard(true);notify('Reply sent')}else if(a==='teamchat'){await api('/team-messages','POST',{...b,team_id:teamChatId});f.reset();await refreshTeamChat();notify('Team message sent')}else if(a==='reportrequest'){await api('/reporting-line','POST',b);await reportingPanel();notify('Reporting request saved')}else if(a==='reportreview'){await api('/reporting-line/review','POST',{employee_id:Number(id),approve:e.submitter?.value==='approve'});await reportingPanel();notify('Reporting decision saved')}else if(a==='targetreview'){await api('/target-reviews','POST',{agent_id:Number(id),day:f.dataset.form.split(':')[2],note:b.note});await targetReviewPage();notify('Management review recorded')}else if(a==='contactstatus'){if(b.classification==='SALE_PENDING'&&!b.reason?.trim())throw new Error('Enter sale details for management review.');await api('/leads/'+id+'/classification','POST',b);await lead(id);notify('Contact status saved')}else if(a==='leadtags'){if(b.follow_up_ist){const d=new Date(b.follow_up_ist+':00+05:30');if(!Number.isFinite(d.getTime()))throw new Error('Invalid follow-up date');b.follow_up=d.toISOString()}else b.follow_up=null;delete b.follow_up_ist;await api('/leads/'+id+'/classification','POST',b);await lead(id);notify('Tags and status saved to server')}else if(a==='clientreview'){if(!await portalDialog('Record review decision','Confirm that you have reviewed the current client record.'))return;await api('/client-reviews/'+id,'POST',b);await lead(Number(id));notify('Management review recorded')}else if(a==='customerentry'){await saveCustomerEntry(f,b)}else if(a==='entryaudio'){await uploadRecording(id,f.elements.file.files[0],f.querySelector('[data-upload-status]'));f.innerHTML='<p>Recording attached.</p>';notify('Recording attached')}else if(a==='prodsubmit'){await api('/productivity/submit','POST',{notes:b.notes});await productivityPage();notify('Daily report saved')}else if(a==='proddate'){productivityDay=b.day;await productivityPage()}else if(a==='prodaward'){await api('/productivity/incentives','POST',{agent_id:Number(id),day:b.day,amount_paise:Math.round(Number(b.amount)*100),reason:b.reason});await productivityDetail(Number(id));notify('Incentive approval recorded')}else if(a==='prodmonth'){await productivityDetail(Number(id),b.month)}else if(a==='insights'){await api('/insights/'+id,'POST',{authorized:b.authorized});await call(id);notify('AI review generated — verify against original notes')}else if(a==='tagcatalog'){await api('/tag-catalog','POST',{name:b.name,active:b.active});tagsLoaded=false;await ensureTags();await tagCatalogPage();notify('Tag catalogue saved')}else if(a==='workrules'){await api('/workday-exceptions','POST',{agent_id:Number(b.agent_id),day:b.day,reason:b.reason,clear:b.clear});await workRules();notify('Workday exception updated')}else if(a==='clientpayment'){await api('/revenue/'+id+'/payment','POST',{amount_paise:Math.round(Number(b.amount)*100),reference:b.reference});await revenuePage();notify('Client receipt recorded')}else if(a==='handover'){await api('/revenue/'+id+'/handover','POST',b);await revenuePage();notify('Handover saved')}else if(a==='auditassign'){await api('/audit-assignments','POST',{call_id:Number(id),auditor_id:Number(b.auditor_id)});await auditAssignments();notify('Review assigned')}else if(a==='dailygoal'){await api('/daily-target','POST',{agent_id:Number(id),target:Number(b.target)});await workday();notify('Daily target updated')}else if(a==='numberlookup'){const r=await api('/workday/lookup?phone='+encodeURIComponent(b.phone));if(r.lead)await lead(r.lead.id);else {newLead();const el=app.querySelector('form[data-form=newlead] input[name=phone]');if(el){el.value=r.phone;app.querySelector('input[name=business]').focus()}}}else if(a==='recoveryrequest'){const r=await api('/auth/forgot','POST',b);login();notify(r.message)}else if(a==='recoveryreset'){if(b.password!==b.confirm)throw new Error('Passwords do not match');const r=await api('/auth/reset','POST',{token:b.token,password:b.password});history.replaceState(null,'',location.pathname);login('',r.username||'');notify('Password set. Sign in with your username.')}else if(a==='campaignnew'){await api('/campaigns','POST',b);await campaigns();notify('Campaign created')}else if(a==='campaignedit'){await api('/campaigns/'+id,'PATCH',b);await campaigns();notify('Campaign saved')}else if(a==='campaignassign'){await api('/leads/'+id+'/campaign','POST',b);await lead(id);notify('Assignment saved')}else if(a==='procure'){b.services=[...f.querySelectorAll('[name=services]:checked')].map(el=>el.value);const r=await api('/procurement','POST',b);await lead(r.id);notify('Prospect captured')}else if(a==='procureverify'){await api('/procurement/'+id+'/verify','POST',b);await lead(id);notify('Verification saved')}else if(a==='commdraft'){await api('/leads/'+id+'/communications','POST',b);await communicationPage(id);notify('Draft saved')}else if(a==='commsend'){await api('/communications/'+id+'/send-email','POST',b);await communicationPage(f.dataset.form.split(':')[2]);notify('Email accepted by Brevo; delivery not verified')}else if(a==='commconfirm'){await api('/communications/'+id+'/confirm','POST',b);await communicationPage(f.dataset.form.split(':')[2]);notify('External send recorded')}else if(a==='coachnew'){await api('/calls/'+id+'/coaching','POST',b);await call(id);notify('Coaching assigned')}else if(a==='coachack'||a==='coachclose'){await api('/coaching/'+id,'POST',{action:a==='coachack'?'ACK':'CLOSE',note:b.note});await coachingPage();notify('Coaching updated')}else if(a==='speakerreview'){const mapping=Object.fromEntries([...f.querySelectorAll('[data-speaker]')].map(el=>[el.dataset.speaker,el.value]));await api('/calls/'+id+'/speaker-review','POST',{mapping,confirmed:b.confirmed});await call(id);notify('Speaker review saved')}else if(a==='payout'){await api('/commissions/'+id+'/payout','POST',b);await commissions();notify('Payout recorded')}else if(a==='reportperiod'){reportPeriod=b.period;await reports()}else if(a==='allocate'){const ids=[...f.querySelectorAll('input[name=lead_id]:checked')].map(x=>Number(x.value)),owners=[...f.querySelectorAll('input[name=owner_id]:checked')].map(x=>Number(x.value));const r=await api('/allocation','POST',{ids,owners});await allocation();notify(`${r.assigned} reassigned; ${r.skipped.length} protected/skipped`)}else if(a==='target'){await api('/targets','POST',{agent_id:Number(b.agent_id),month:b.month,call_target:Number(b.call_target),sale_target:Number(b.sale_target),revenue_paise:Math.round(Number(b.revenue)*100),rate_bps:Math.round(Number(b.rate)*100)});await reports();notify('Monthly target saved')}else if(a==='sale'){await api('/sales','POST',{lead_id:Number(id),amount_paise:Math.round(Number(b.amount)*100),rate_bps:Math.round(Number(b.rate)*100),reference:b.reference});await lead(id);notify('Verified sale recorded')}else if(a==='transcript'){await api('/calls/'+id+'/transcript','POST',{authorized:b.authorized});await call(id);notify('Transcription queued; refresh after processing')}else if(a==='login'){showLoading('Signing you in','Verifying your account and preparing your workspace…');try{const result=await api('/login','POST',b);me=result;await go('workspace');const owner=me.id;api('/me').then(user=>{if(me?.id===owner)me=user}).catch(()=>{});pollAlerts();refreshPresence();connectLive();if(result.login_alert==='email_missing')notify('Signed in. Ask your administrator to register your email for security alerts.');else if(result.login_alert==='provider_review')notify('Signed in. Security email delivery needs provider review.');else if(result.login_alert==='queued')notify('Signed in. Security email queued.')}finally{hideLoading()}}else if(a==='filter'){filters={...b,offset:0};await leads()}else if(a==='callfilter'){callFilters=b;callOffset=0;await calls()}else if(a==='newlead'){const r=await api('/leads','POST',b);await lead(r.id);notify('Lead created')}else if(a==='editlead'){if(!isHigh())delete b.eligible;await api('/leads/'+id,'PATCH',b);await lead(id);notify('Lead saved')}else if(a==='quicklead'){await api('/leads/'+id,'PATCH',b);notify('Customer details saved')}else if(a==='notes'){await api('/calls/'+id+'/notes','POST',b);const disp=app.querySelector('form[data-form="disposition:'+id+'"]');if(disp)for(const k of ['customer_voice','associate_voice','remarks'])disp.elements[k].value=b[k];notify('Notes saved')}else if(a==='disposition'){clearTimeout(draftTimer);await draftPending.catch(()=>{});b.duration=Number(b.duration);b.customer_details=callDetails();await api('/calls/'+id+'/disposition','POST',b);draftDirty=false;await refreshContext();if(me.role==='ASSOCIATE')await workday();else await call(id);notify('Disposition completed and saved to server')}else if(a==='recording'){const file=f.elements.file.files[0];await flushDraft();await uploadRecording(id,file,f.querySelector('[data-upload-status]'));await call(id);notify('Recording attached')}else if(a==='audit'){const scores=Object.fromEntries(Object.keys(scoreMax).map(k=>[k,Number(b[k])]));await api('/calls/'+id+'/audit','POST',{scores,remarks:b.remarks,quality_tags:b.quality_tags});await call(id);notify('Audit submitted')}else if(a==='comment'){await api('/calls/'+id+'/comments','POST',b);await call(id);notify('Comment posted')}else if(a==='newteam'){await api('/teams','POST',b);await refreshContext(true);await go('team');notify('Team created')}else if(a==='newinvite'){if(['ASSOCIATE','TL','AUDITOR'].includes(b.role)&&!b.team_id)throw new Error('Select a team for this role.');const r=await api('/users','POST',{...b,invite:true});lastInvitation={username:r.username,accepted:r.email_accepted};await refreshContext(true);await go('team')}else if(a==='newuser'){const r=await api('/users','POST',b);await refreshContext(true);await go('team');notify(b.invite?(r.email_accepted?'Account created; invitation accepted':'Account created; check Email operations'):'Account created')}else if(a==='password'){await api('/password','POST',b);me=null;login();notify('Password changed. Sign in again.')}else if(a==='import'){const file=f.elements.csv.files[0];if(file.size>1024*1024)throw new Error('CSV is too large');const rows=parseCSV(await file.text()).map(r=>({...r,eligible:b.eligible}));const r=await api('/leads/import','POST',{rows});document.querySelector('#import-result').innerHTML=`<p><b>${r.added} leads imported.</b></p>${r.errors.map(x=>`<div class="entry">Row ${x.row}: ${E(x.error)}</div>`).join('')}`;notify('Import finished')}}catch(e){notify(e.message,'bad')}finally{if(btn)btn.disabled=false}});
async function loginActivity(){const rows=await api('/login-activity?include_logout=1');layout(title('Sign-in and sign-out activity','Successful sign-ins and explicit sign-outs · location is network-estimated, not GPS.')+`<section class="card">${table(['Account','Event','Time (IST)','Device','Browser / OS','Approximate location'],rows.map(r=>[E(r.name+' · '+r.username),E(human(r.action)),E(fmt(r.signed_in_at||r.created_at)),E(r.device||'—'),E(r.browser?r.browser+' / '+r.os:'—'),E(r.location||'—')]))}</section>`)}
const loading=document.getElementById('brand-loading');function showLoading(title,detail){if(!loading)return;loading.querySelector('[data-loading-title]').textContent=title;loading.querySelector('[data-loading-detail]').textContent=detail;loading.hidden=false;app.inert=true;}function hideLoading(){if(loading)loading.hidden=true;app.inert=false;const intro=app.querySelector('.login-stage.intro');if(intro){intro.classList.remove('intro');void intro.offsetWidth;intro.classList.add('intro')}}
// Keep only route identifiers in browser history. CRM content and credentials stay on the server.
let currentRoute=null,restoringRoute=false;
const routeKey=r=>JSON.stringify(r||null);
function recordRoute(route){
 if(restoringRoute||!me||routeKey(route)===routeKey(currentRoute))return;
 const state={biRoute:route};
 if(!currentRoute)history.replaceState(state,'',location.pathname+location.search);
 else history.pushState(state,'',location.pathname+location.search);
 currentRoute=route;
}
async function renderRoute(route){
 if(!route)return go('workspace');
 const id=Number(route.id);
 if(route.kind==='entry'&&['lead','conversation','recording'].includes(route.mode)&&canWrite())return entryPage(route.mode);
 if(route.kind==='page'&&workspaceItems().some(([key])=>key===route.key))return go(route.key);
 if(Number.isSafeInteger(id)&&id>0){
  if(route.kind==='lead')return lead(id);
  if(route.kind==='call')return call(id);
  if(route.kind==='employee')return employeeProfile(id);
  if(route.kind==='tag'&&canWrite())return tagLead(id);
  if(route.kind==='forward'&&canWrite())return forwardPage(id);
  if(route.kind==='communications')return communicationPage(id);
  if(route.kind==='productivity'&&me.role!=='AUDITOR')return productivityDetail(id,route.month);
 }
 return go('workspace');
}
async function restoreInitialRoute(){
 const route=history.state?.biRoute;
 if(!route){await go('workspace');return}
 currentRoute=route;restoringRoute=true;
 try{await renderRoute(route)}catch{currentRoute=null;await go('workspace')}
 finally{restoringRoute=false}
}
window.addEventListener('popstate',async e=>{
 if(!me)return;
 const previous=currentRoute,route=e.state?.biRoute||{kind:'page',key:'workspace'};
 try{
  if(entryDirty&&!await confirmEntryLeave())throw new Error('Navigation cancelled');
  await flushDraft();
 }catch(err){
  if(previous)history.pushState({biRoute:previous},'',location.pathname+location.search);
  if(err.message!=='Navigation cancelled')notify('Could not save the current draft. Retry before leaving.','bad');
  return;
 }
 document.querySelectorAll('dialog[open]').forEach(d=>d.close());
 currentRoute=route;restoringRoute=true;
 try{await renderRoute(route)}catch(err){notify(err.message,'bad');await go('workspace')}
 finally{restoringRoute=false}
});
async function boot(){const token=location.hash.match(/^#reset=([a-f0-9]{64})$/)?.[1];if(token){history.replaceState(null,'',location.pathname);recovery(token);return}if(location.protocol==='file:'){login('Open the server URL printed by npm start (normally http://localhost:3000), not index.html.');return}try{me=await api('/me');await restoreInitialRoute();pollAlerts();refreshPresence();connectLive()}catch(e){login(e.status===401?'':e.message)}}
// Phase 04 operational screens. The server remains the source of truth.
const manageOps=()=>isHigh()||me.role==='TL';
const serviceChoices=['WEBSITE','ECOMMERCE','APP','CRM','ERP','POS','WHATSAPP','OTHER'];
function campaignFields(c={}){return field('name','Campaign name',c.name,'text',true)+(c.id?'':select('team_id','Team',teams.map(t=>({value:t.id,label:t.name})),teams[0]?.id,true))+textArea('goal','Campaign objective',c.goal)+textArea('script','Approved calling script',c.script,true)+(c.id?select('state','Status',['ACTIVE','PAUSED'],c.state):'')}
async function campaigns(){const rows=await api('/campaigns');layout(title('Sales campaigns','Team-specific scripts and campaign activity. Paused campaigns cannot be dialled.')+`<div class="grid2"><div>${manageOps()?`<section class="card"><h2>Create campaign</h2><form data-form="campaignnew"><div class="fields">${campaignFields()}</div><div class="actions"><button class="primary">Create campaign</button></div></form></section>`:''}<section class="card"><h2>Campaign overview</h2>${table(['Campaign','Team','Leads','Calls','State'],rows.map(c=>[E(c.name),E(c.team_name),E(c.leads),E(c.calls),pill(c.state)]))}</section></div><div>${rows.map(c=>`<section class="card"><div class="row spread"><h2>${E(c.name)}</h2>${pill(c.state)}</div><p>${E(c.goal)}</p>${manageOps()?`<form data-form="campaignedit:${c.id}"><div class="fields">${campaignFields(c)}</div><div class="actions"><button>Save campaign</button></div></form>`:`<div class="textblock">${E(c.script)}</div>`}</section>`).join('')||'<section class="card empty">No campaigns in your scope.</section>'}</div></div>`)}
let reviewOffset=0;
async function clientReviewQueue(){
 const d=await api('/client-reviews?offset='+reviewOffset);
 layout(title('Client reviews','Management review of saved client records.')+
 `<section class="card">${table(['Business','Review status','Updated',''],d.rows.map(r=>[E(r.business),pill(r.status),E(fmt(r.updated_at)),button('Review record','lead:'+r.id)]))}
 <div class="actions">${reviewOffset?button('Previous','reviewpage:previous'):''}${reviewOffset+50<d.total?button('Next','reviewpage:next'):''}</div></section>`);
}
function clientReviewPanel(l){
 if(!isHigh())return '';
 return `<section class="card" data-review-panel><h2>Management verification</h2>
 <p class="muted">Review the client details and saved notes before recording a decision. Changes require a new review.</p>
 <div data-review-content><button type="button" data-action="loadreview:${l.id}">Open verification</button></div></section>`;
}
async function loadClientReview(id){
 const root=app.querySelector('[data-review-content]');if(!root)return;
 const r=await api('/client-reviews/'+id);if(!root.isConnected)return;
 root.innerHTML=`<p>${pill(r.status)} ${r.reviewer?' · '+E(r.reviewer):''}</p>
 <form data-form="clientreview:${id}"><input type="hidden" name="revision" value="${E(r.revision)}">
 ${select('decision','Review decision',[{value:'',label:'Select a decision'},'VERIFIED','CHANGES_REQUESTED'],'',true)}
 ${textArea('reason','Review note',r.reason||'',true)}
 <div class="actions"><button class="primary">Record decision</button></div></form>`;
}
async function procurement(){const rows=await api('/procurement');layout(title('Procurement Studio','Structured research and verification form. Leads remain blocked until cleared.')+`${canWrite()?`<section class="card"><h2>New prospect • digital intake</h2><form data-form="procure"><div class="section-label">01 / Business identity</div><div class="fields">${field('business','Business name','','text',true)}${field('phone','Contact number','','tel',true)}${field('contact','Contact person')}${field('email','Business email','','email')}${field('city','City / state')}${field('industry','Industry')}${field('website','Website or social profile')}${select('decision_maker','Contact role',['UNKNOWN','OWNER','MANAGER','STAFF','OTHER'],'UNKNOWN',true)}${assignment()}</div><div class="section-label">02 / Service opportunities</div><div class="checkgrid">${serviceChoices.map(s=>`<label class="check"><input type="checkbox" name="services" value="${s}">${E(human(s))}</label>`).join('')}</div><div class="fields">${field('budget','Budget / estimated ticket')}${field('tags','Tags (comma separated)')}${textArea('requirement','Observed requirements')}${textArea('notes','Research observations')}</div><div class="section-label">03 / Source and contact clearance</div><div class="fields">${select('source','Source',['PUBLIC_BUSINESS','REFERRAL','INBOUND','CLIENT_LIST','OTHER'],'PUBLIC_BUSINESS',true)}${field('source_ref','Source URL / reference','','text',true)}<input type="hidden" name="verification" value="UNVERIFIED"><p class="muted">Submitted records require management verification before contact clearance.</p>${textArea('contact_basis','Source and permission evidence')}</div><div class="actions"><button class="primary">Submit prospect</button></div></form></section>`:''}<section class="card"><h2>Procurement register</h2>${table(['Business','Source','Verification','Call clearance','Services',''],rows.map(r=>[E(r.business),E(r.source_ref),pill(r.verification),r.eligible?'Cleared':'Blocked',E(arr(r.services).join(', ')),button('Open','lead:'+r.lead_id)]))}</section>`)}
function leadOps(l,cs){return `<section class="card"><h2>Campaign & research</h2>${l.campaign?`<b>${E(l.campaign.name)}</b> ${pill(l.campaign.state)}<div class="textblock">${E(l.campaign.script)}</div>`:'<p class="muted">No campaign assigned.</p>'}${manageOps()?`<form data-form="campaignassign:${l.id}">${select('campaign_id','Assign campaign',[{value:'',label:'No campaign'},...cs.filter(c=>c.team_id===l.team_id).map(c=>({value:c.id,label:c.name+' · '+c.state}))],l.campaign?.id)}<div class="actions"><button>Save assignment</button></div></form>`:''}${l.procurement?`<h3>Procurement record</h3><p>${E(l.procurement.source_ref)} · ${E(l.procurement.verification)}</p><div class="textblock">${E(l.procurement.contact_basis)}</div><p>${E(l.procurement.notes)}</p>${isHigh()?`<form data-form="procureverify:${l.id}">${select('verification','Review status',['UNVERIFIED','VERIFIED'],l.procurement.verification)}${textArea('contact_basis','Documented permission / eligibility',l.procurement.contact_basis)}${checked('eligible','Approve contact clearance',!!l.eligible)}<div class="actions"><button>Save verification</button></div></form>`:''}`:''}</section>`}
async function communicationPage(id){recordRoute({kind:'communications',id});page='lead-detail';const [l,rows]=await Promise.all([api('/leads/'+id),api('/leads/'+id+'/communications')]);layout(title('Customer communications',l.business,button('Back to lead','lead:'+id))+`<section class="card"><div class="notice">Create a draft. Authorized email can be sent via Brevo when configured; WhatsApp remains manual. Accepted means the provider accepted the email, not confirmed delivery.</div>${canWrite()&&l.eligible&&!l.dnc?`<form data-form="commdraft:${id}"><div class="fields">${select('channel','Channel',['EMAIL','WHATSAPP'],'EMAIL',true)}${textArea('message','Message','',true)}${checked('authorized','Customer has permitted contact via this channel')}</div><div class="actions"><button class="primary">Save draft</button></div></form>`:'<p>New drafts are unavailable for this contact.</p>'}</section>${rows.map(r=>`<section class="card"><div class="row spread"><h2>${E(r.channel)} · ${E(r.recipient)}</h2>${pill(r.status)}</div><p class="muted">${E(r.actor)} · ${E(fmt(r.created_at))}</p><div class="textblock">${E(r.message)}</div>${r.status==='DRAFT'&&canWrite()&&(r.actor_id===me.id||isHigh())?`${l.eligible&&!l.dnc?`<div class="actions">${button('Copy message','copycomm:'+r.id)}</div>${r.channel==='EMAIL'&&me.can_send_email?`<form data-form="commsend:${r.id}:${id}">${field('subject','Email subject','Follow-up from Bharat Infotechs','text',true)}${checked('confirmed','I confirm the recipient permits this email and approve sending now')}<div class="actions"><button class="primary">Send via Brevo</button></div></form>`:''}`:'<p>Contact now blocked; do not send this draft.</p>'}<form data-form="commconfirm:${r.id}:${id}">${field('reference','External send reference','','text',true)}${checked('confirmed','I already sent this message through an approved channel')}<div class="actions"><button>Record external send</button></div></form>`:`<p>${E(r.reference)}</p>${r.channel==='EMAIL'&&r.reference&&['ACCEPTED','DELIVERED','DEFERRED','BOUNCED','BLOCKED','FAILED'].includes(r.status)&&canWrite()&&(r.actor_id===me.id||isHigh())?button('Check delivery','commdelivery:'+r.id):''}`}</section>`).join('')}`);commCache=rows}
let commCache=[];
async function coachingPage(){const rows=await api('/coaching');layout(title('Quality coaching','Critical errors, corrective action plans and reviewer closure.')+rows.map(h=>`<section class="card"><div class="row spread"><h2>${E(h.business)} · ${E(h.agent)}</h2><div>${pill(h.severity)} ${pill(h.status)}</div></div><p>${E(human(h.category))} · Reviewed by ${E(h.reviewer)}</p><div class="textblock">${E(h.feedback)}</div>${h.ack_note?`<h3>Associate action plan</h3><div class="textblock">${E(h.ack_note)}</div>`:''}<div class="actions">${button('Review call','call:'+h.call_id)}</div>${h.status==='OPEN'&&h.agent_id===me.id?`<form data-form="coachack:${h.id}">${textArea('note','Action plan','',true)}<div class="actions"><button class="primary">Acknowledge</button></div></form>`:''}${h.status==='ACKNOWLEDGED'&&canAudit()&&h.agent_id!==me.id?`<form data-form="coachclose:${h.id}"><button>Close coaching</button></form>`:''}</section>`).join('')+(!rows.length?'<section class="card empty">No coaching assignments yet.</section>':''))}
function callOps(c,own,active){const labels=[...new Set(arr(c.transcript?.segments).map(s=>s.speaker))];let map={};try{map=JSON.parse(c.speaker_review?.mapping||'{}')}catch{}return `${c.campaign?`<section class="card"><h2>Campaign script · ${E(c.campaign.name)}</h2><div class="textblock">${E(c.campaign.script)}</div><small>Script saved at call initiation.</small></section>`:''}${c.speaker_review?`<section class="card"><h2>Reviewed transcript by role</h2>${['CUSTOMER','ASSOCIATE','UNKNOWN'].map(role=>`<h3>${E(human(role))}</h3><div class="textblock">${E(arr(c.transcript?.segments).filter(s=>(map[s.speaker]||'UNKNOWN')===role).map(s=>s.text).join('\n')||'—')}</div>`).join('')}<small>Reviewer-assigned speaker identities; transcription text remains machine generated.</small></section>`:''}${canAudit()&&!own&&!active?`<section class="card"><h2>Assign quality coaching</h2><form data-form="coachnew:${c.id}"><div class="fields">${select('severity','Severity',['COACHING','CRITICAL'],'COACHING')}${select('category','Category',['COMPLIANCE','MISREPRESENTATION','COMMUNICATION','DOCUMENTATION','FOLLOW_UP','OTHER'],'COMMUNICATION')}${textArea('feedback','Corrective feedback','',true)}</div><div class="actions"><button class="primary">Assign coaching</button></div></form></section>${c.transcript?.status==='DONE'&&labels.length?`<section class="card"><h2>Verify transcript speakers</h2><form data-form="speakerreview:${c.id}">${labels.map((s,i)=>`<label>${E(s)}<select name="speaker${i}" data-speaker="${E(s)}">${opts(labels.length<2?['UNKNOWN']:['UNKNOWN','CUSTOMER','ASSOCIATE'],map[s]||'UNKNOWN')}</select></label>`).join('')}${checked('confirmed','I listened to the recording and confirmed identities where possible')}<div class="actions"><button>Save speaker review</button></div></form></section>`:''}`:''}`}
async function commissions(){const rows=await api('/commissions');const d=await api('/reports?period=month').catch(()=>null);const board=[...(d?.associates||[])].sort((a,b)=>b.sales-a.sales||b.revenue_paise-a.revenue_paise);layout(title('Sales leaderboard & commissions','Approved project values and recorded full payouts. No money is transferred by the portal.',`<a class="btn" href="/api/commissions?format=csv">Export ledger</a>`)+`<section class="card"><h2>Monthly leaderboard · authorized scope</h2>${d?table(['Rank','Associate','Calls','Sales','Revenue','Commission'],board.map((a,i)=>[i+1,E(a.name),E(a.calls),E(a.sales),E(money(a.revenue_paise)),E(money(a.commission_paise))])):'<p>Leaderboard temporarily unavailable. The ledger below remains available.</p>'}</section><section class="card"><h2>Commission ledger</h2><p class="muted">Collection review flags payouts recorded while a client balance remains. Commission policy is unchanged.</p>${table(['Business','Associate','Project','Commission','Paid','Client receipts','Client balance','Review','Reference'],rows.map(r=>[E(r.business),E(r.agent),E(money(r.amount_paise)),E(money(r.commission_paise)),E(money(r.paid_paise)),E(money(r.received_paise)),E(money(r.outstanding_paise)),r.collection_review?'Payout with outstanding client balance':'—',E(r.payout_reference||'—')]))}</section>${isHigh()?rows.filter(r=>!r.paid_paise&&r.commission_paise>0).map(r=>`<section class="card"><h2>Record payout · ${E(r.business)}</h2><p>${E(r.agent)} · ${E(money(r.commission_paise))}</p><form data-form="payout:${r.id}">${field('reference','Verified payout reference','','text',true)}${checked('confirmed','Full commission was actually paid outside the portal')}<div class="actions"><button>Record full payout</button></div></form></section>`).join(''):''}`)}


function portalDialog(title,description,input){return new Promise(resolve=>{const opener=document.activeElement;const d=document.createElement('dialog');d.className='portal-dialog';d.innerHTML=`<form method="dialog"><div class="row spread"><h2>${E(title)}</h2><button type="button" data-close aria-label="Close">\u00d7</button></div><p class="muted">${E(description)}</p>${input?`<label>${E(input.label)}${input.type==='select'? `<select name="value" required>${(input.options||[]).map(o=>`<option value="${E(o.value)}" ${String(o.value)===String(input.value)?'selected':''}>${E(o.label)}</option>`).join('')}</select>` : `<input name="value" type="${E(input.type)}" value="${E(input.value||'')}" ${input.min?'minlength="'+input.min+'" required':''} autocomplete="off">`}</label>`:''}<div class="actions"><button type="button" data-close>Cancel</button><button class="primary" value="save">${input?'Save':'Confirm'}</button></div></form>`;document.body.append(d);d.querySelectorAll('[data-close]').forEach(x=>x.onclick=()=>d.close('cancel'));d.addEventListener('close',()=>{const result=d.returnValue==='save'?(input?d.querySelector('[name=value]').value:true):(input?null:false);d.remove();if(opener&&opener.isConnected&&typeof opener.focus==='function')opener.focus();resolve(result)},{once:true});d.showModal();const first=input?d.querySelector('[name=value]'):d.querySelector('.primary');first?.focus();if(input&&input.type!=='select')first?.select?.()})}
const deskStages=['HOT','WARM','COLD','FROZEN','NEGOTIATION','SALE_PENDING','SALE'];
const stageName=k=>({NEGOTIATION:'Negotiations',SALE_PENDING:'Sale pending',SALE:'Sale'}[k]||human(k));
let deskFilter='',deskPollBusy=false;
function deskStats(d){const total=d.agents.reduce((s,a)=>s+a.connected,0),goal=d.agents.reduce((s,a)=>s+a.target,0),attempts=d.agents.reduce((s,a)=>s+a.attempts,0);return `<section class="card desk-goal"><div><div class="eyebrow">DAILY CONNECTION TARGET · IST</div><h2>${total} / ${goal} connected</h2><progress max="${Math.max(goal,1)}" value="${Math.min(total,goal)}"></progress><small>${Math.max(0,goal-total)} remaining · distinct customers</small></div><div class="desk-kpis"><div><small>Attempts</small><strong>${attempts}</strong></div><div><small>Open records</small><strong>${d.active.length}</strong></div><div><small>Completed</small><strong>${total}</strong></div></div></section>`}
function deskStagePanel(d){return `<section class="card desk-stages"><div class="row spread"><h2>${me.role==='ASSOCIATE'?'My lead classifications':'Team lead classifications'}</h2><small>All saved leads</small></div><div class="stage-grid">${deskStages.map(k=>`<button type="button" data-action="deskstage:${k}" class="stage-tile ${E(k)} ${deskFilter===k?'selected':''}"><span>${E(stageName(k))}</span><strong>${E(d.stages[k]||0)}</strong></button>`).join('')}</div></section>`}

function teamTotalsCards(d){
 const teams=d.team_totals||[];
 return `<div class="team-targets"><h3>Team targets · today (IST)</h3>${teams.map(t=>`<article class="team-target-card">
 <div class="row spread"><b>${E(t.team_name)}</b><span class="pill ${t.status==='TARGET_MET'?'DONE':'WARM'}">${E(human(t.status))}</span></div>
 <p><strong>${E(t.connected)} / ${E(t.target)}</strong> sum of employee distinct connections</p>
 <progress max="${Math.max(1,t.target)}" value="${t.target-t.remaining}"></progress>
 <small>${t.members} associates · ${t.met} met target · ${t.excused} approved exceptions · ${t.remaining} individual connections remaining</small>
 <p class="muted">${t.attempts} documented attempts · ${t.connected_calls} connected calls</p>
 ${t.team_id?button('Open team chat','openchat:'+t.team_id):''}</article>`).join('')||'<p>No active associates in scope.</p>'}</div>`;
}
async function employeeProfile(id){
 recordRoute({kind:'employee',id});page='user-profile';
 const d=await api('/employee-profiles/'+id),u=d.person,m=d.metrics;
 layout(title(u.name+' · '+employeeCode(u.id),human(u.role)+' · '+(u.team_name||'No team'),button('Back','backpage'))+
 `<section class="card"><h2>Employee profile</h2>${table(['Field','Value'],[['Employee ID',E(employeeCode(u.id))],['Username',E(u.username)],['Status',u.active?'Active':'Disabled'],['Reporting manager',d.reporting?.manager_name?E(d.reporting.manager_name)+' · '+E(employeeCode(d.reporting.manager_id)):'Not assigned'],['Team leader',d.reporting?.tl_name?E(d.reporting.tl_name)+' · '+E(employeeCode(d.reporting.tl_id)):'Not assigned']])}</section>
 <section class="card"><h2>Today · ${E(d.day)} IST</h2><div class="metrics">${[['Distinct connected',m.connected],['Daily target',m.target??'—'],['Documented attempts',m.attempts],['Status',m.excused?'Approved exception':m.target==null?'Not applicable':m.connected>=m.target?'Target met':'In progress']].map(([k,v])=>`<div class="metric"><small>${E(k)}</small><strong>${E(v)}</strong></div>`).join('')}</div></section>
 <section class="card"><h2>Recent calls</h2>${table(['Customer','Started','Outcome','Classification',''],d.calls.map(c=>[E(c.business),E(fmt(c.started_at)),pill(c.outcome||c.phase),pill(c.classification||'—'),button('Open call','call:'+c.id)]))}</section>
 <section class="card"><h2>Assigned customer records</h2>${table(['Customer','Status','Updated',''],d.leads.map(l=>[E(l.business),pill(l.status),E(fmt(l.updated_at)),button('Open lead','lead:'+l.id)]))}</section>
 <section class="card"><h2>Recent activity</h2>${table(['Action','Time'],d.events.map(e=>[E(human(e.action)),E(fmt(e.created_at))]))}</section>`);
}
async function teamChatPage(){
 const ts=await api('/teams');
 if(!ts.some(t=>t.id===teamChatId))teamChatId=ts[0]?.id||null;
 layout(title('Team chat','Team messages and notices · server synced')+
 `<section class="card team-chat-panel"><h2>Team conversation</h2>
 ${me.role==='ADMIN'&&ts.length?select('chat_team','Team',ts.map(t=>({value:t.id,label:t.name})),teamChatId):''}
 ${!teamChatId?'<p>No team assigned. Create or assign a team to start chatting.</p>':`
 <div data-team-chat-list class="team-chat-history" role="log" aria-label="Team messages" tabindex="0">Loading messages…</div>
 ${me.role!=='AUDITOR'?`<form data-form="teamchat"><div class="fields">${textArea('body','Message','',true)}
 ${isHigh()||me.role==='TL'?select('kind','Post as',['MESSAGE','NOTICE'],'MESSAGE'):''}</div><button class="primary">Send to team</button></form>`:''}`}</section>`);
 refreshTeamChat();
}
function deskActivity(d){const own=me.role==='ASSOCIATE';return `<section class="card"><h2>${own?'My activity':'Team performance'}</h2>${!own?teamTotalsCards(d):''}${d.agents.map(a=>`<div class="entry"><div class="row spread"><b>${E(a.name)} · ${E(employeeCode(a.id))}</b>${a.excused?'<span class="pill DONE">Approved exception</span>':a.connected>=a.target?'<span class="pill DONE">Target met</span>':'<span class="pill WARM">In progress</span>'}</div>${!own&&['ADMIN','MANAGER','TL'].includes(me.role)?button('View employee profile','employeeprofile:'+a.id):''}<p>${a.connected}/${a.target} connected · ${a.attempts} documented attempts · ${a.connected_calls} connected calls</p><progress max="${a.target}" value="${Math.min(a.connected,a.target)}"></progress><div class="row">${Object.entries(a.classifications).map(([k,v])=>`<span class="tag">${E(human(k))} · ${v}</span>`).join('')}</div></div>`).join('')||'<p>No associates in your scope.</p>'}</section>${!own?`<section class="card"><h2>Open call records</h2>${table(['Associate','Customer','Started',''],d.active.map(c=>[E(c.agent),E(c.business),E(fmt(c.started_at)),button('Review','call:'+c.id)]))}<small>Open record does not confirm an active phone connection.</small></section>`:''}<section class="card"><h2>Today’s completed calls</h2>${table(['Customer','Number','Outcome','Classification',''],d.recent.map(c=>[E(c.business),E(c.phone),pill(c.outcome),pill(c.classification||'—'),button('Open','call:'+c.id)]))}</section>`}
// One quick-tag catalogue. These lists were previously hardcoded three times -- in
// customer entry, conversation entry and call disposition -- and had drifted apart,
// so the same associate saw different tags on different screens. Administration ->
// Tag catalogue still overrides them for the whole workspace.
const SERVICE_TAGS=['Website','E-commerce','App','CRM','ERP','POS','WhatsApp'];
const STATUS_TAGS=['Hot','Warm','Cold','Frozen','Follow-up','Negotiation','Sale Pending'];
const CALL_TAGS=['Budget issue','Callback requested','Demo required','Decision maker unavailable'];
const DEFAULT_QUICK_TAGS=[...SERVICE_TAGS,...STATUS_TAGS];
function tagRow(tags,selected=[],pressed=false){
 return `<div class="row">${tags.map(t=>{const on=selected.includes(t);const b=button(t,'quicktag:'+t,on?'selected':'');return pressed?b.replace('<button ','<button aria-pressed="'+(on?'true':'false')+'" '):b}).join('')}</div>`;
}
// Customer entry splits the catalogue so "which service is this customer interested
// in" and "how warm are they" read as two questions rather than one wall of chips.
function quickTagFields(selected=[],pressed=false){
 if(configuredTags)return `<div class="wide tag-options"><small>Quick tags · optional</small>${tagRow(configuredTags,selected,pressed)}</div>`;
 return `<div class="wide tag-options"><small>Quick tags · optional</small>`+
  `<small class="tag-group-label">Service interested in</small>${tagRow(SERVICE_TAGS,selected,pressed)}`+
  `<small class="tag-group-label">Customer status</small>${tagRow(STATUS_TAGS,selected,pressed)}</div>`;
}

function entryComposer(l={},mode='lead'){
 const tagsValue=arr(l.tags).join(', ');
 const isLead=mode==='lead',recording=mode==='recording';
 return `<section class="card desk-composer" data-entry-card data-entry-mode="${E(mode)}">
 <h2>${isLead?'Lead details':recording?'Conversation recording':'Conversation details'}</h2>
 <p class="muted">${isLead?'Add a customer to your data sheet.':'Find an existing customer by number or enter a new one.'}</p>
 <form data-form="customerentry"><div class="fields">
 ${field('phone','Customer number',l.phone,'tel',true)}<div class="entry-lookup"><button type="button" data-action="entrylookup">Find existing customer</button><small data-entry-lookup role="status"></small></div>
 ${field('business','Business / customer name',l.business,'text',true)}${field('contact','Contact person',l.contact)}
 ${textArea('remarks',isLead?'Lead notes':'Conversation notes / next steps','',true)}
 ${select('classification','Lead classification',[{value:'',label:'Select classification'},...['COLD','WARM','HOT','FROZEN','NEGOTIATION','SALE_PENDING','LOST']],l.status||'')}
 ${field('follow_up_ist','Next follow-up / meeting (IST)',istInput(l.follow_up),'datetime-local')}
 ${field('tags','Tags (comma separated)',tagsValue)}
 ${quickTagFields(arr(l.tags))}
 <details class="wide entry-extra"><summary>More customer details</summary><div class="fields">
 ${field('email','Email',l.email,'email')}${field('city','City / state',l.city)}
 ${field('industry','Business type',l.industry)}${field('source','Lead source',l.source)}
 ${field('website','Website / social URL',l.website)}${field('budget','Budget',l.budget)}
 ${textArea('requirement','Client requirements / overview',l.requirement)}</div></details>
 ${!isLead?`<div class="wide">${checked('conversation','A conversation actually took place').replace('type="checkbox"','type="checkbox" required')}</div>
 <details class="wide entry-extra" ${recording?'open':''}><summary>Attach recording</summary>
 <label>Audio file, up to 12 MB<input type="file" name="recording" accept="audio/*,.m4a,.amr,.3gp,.wav,.mp3" ${recording?'required':''}></label>
 ${checked('record_consent','All participants were informed and recording permission is documented').replace('type="checkbox"',recording?'type="checkbox" required':'type="checkbox"')}
 </details>`:''}` + `</div><div class="actions"><button class="primary">Save customer entry</button></div></form></section>`;

}
let entryLeadId=null;
async function loadEntryLead(id){
 const l=await api('/leads/'+id);await entryPage('conversation');
 const card=app.querySelector('[data-entry-card]');if(card)card.outerHTML=entryComposer(l,'conversation');
}
async function saveCustomerEntry(f,b){
 if(b.follow_up_ist){const d=new Date(b.follow_up_ist+':00+05:30');if(!Number.isFinite(d.getTime()))throw new Error('Invalid follow-up date');b.follow_up=d.toISOString()}delete b.follow_up_ist;
 const file=f.elements.recording?.files[0];
 if(file&&(!b.conversation||!b.record_consent))throw new Error('Confirm the conversation and recording permission before uploading audio.');
 if(file&&(file.size<1||file.size>12*1024*1024))throw new Error('Select an audio recording up to 12 MB.');
 delete b.recording;if(!String(b.tags||'').trim())delete b.tags;const r=await api('/customer-entries','POST',b);
 entryDirty=false;const card=f.closest('[data-entry-card]');
 let uploadError='';
 if(file){try{await uploadRecording(r.call_id,file)}catch(e){uploadError=e.message}}
 const quick=card.dataset.entryMode==='quick';
 card.innerHTML=`<h2>Customer entry saved</h2><p>${E(lid(r.lead_id))} · Saved to the server.</p>
 ${uploadError?`<p role="alert">Recording upload failed: ${E(uploadError)}. Retry below.</p>`:file?'<p>Recording attached.</p>':''}
 ${r.call_id&&b.record_consent&&!file||uploadError?`<form data-form="entryaudio:${r.call_id}"><label>Attach recording<input type="file" name="file" accept="audio/*,.m4a,.amr,.3gp,.wav,.mp3" required></label><div class="actions"><button>Upload recording</button><span data-upload-status role="status"></span></div></form>`:''}
 <div class="actions">${button('Add another customer',quick?'nav:entry':'entrymode:lead','primary')}${button('View lead','lead:'+r.lead_id)}${quick?button('Open my records','nav:datasheet'):''}</div>`;
 await pollDesk();notify('Customer entry saved');
}
let entryDirty=false;
async function confirmEntryLeave(){
 if(!entryDirty)return true;
 const ok=await portalDialog('Leave unsaved entry','Your changes have not been saved to the server. Discard them and continue?');
 if(ok)entryDirty=false;
 return ok;
}
// Keep number fields numeric as they are typed, including on paste. A leading
// plus is kept for an international number; everything else that is not a digit
// is dropped rather than accepted and rejected later by the server.
app.addEventListener('input',e=>{
 const el=e.target;
 if(!el.matches||!el.matches('input[type=tel]'))return;
 const start=el.selectionStart,before=el.value;
 const plus=before.trimStart().startsWith('+');
 const cleaned=(plus?'+':'')+before.replace(/\D/g,'');
 if(cleaned===before)return;
 el.value=cleaned;
 const removed=before.length-cleaned.length;
 try{el.setSelectionRange(Math.max(0,start-removed),Math.max(0,start-removed))}catch{}
});

for(const eventName of ['input','change'])app.addEventListener(eventName,e=>{
 if(e.target.closest('form[data-form="customerentry"]'))entryDirty=true;
});
window.addEventListener('beforeunload',e=>{if(entryDirty){e.preventDefault();e.returnValue=''}});
function flowTile(label,description,action,icon='›'){
 return `<button type="button" class="flow-tile" data-action="${E(action)}"><span class="flow-icon" aria-hidden="true">${E(icon)}</span><span><b>${E(label)}</b><small>${E(description)}</small></span><span aria-hidden="true">›</span></button>`;
}
function quickEntry(){
 return `<section class="card quick-entry" data-entry-card data-entry-mode="quick">
 <div class="entry-heading"><h1>Add customer</h1>${button('Import sheet','nav:importsheet','text-action')}${button('My records','nav:datasheet','text-action')}</div>
 <p class="muted">Enter the number, name and notes. Save to add it to your records.</p>
 <form data-form="customerentry"><div class="fields">
 ${field('phone','Customer number','','tel',true,true)}
 ${field('business','Business / customer name','','text',true,true)}
 ${textArea('remarks','Notes — requirements, discussion or next steps','',true)}
 ${select('classification','Customer status (optional)',[{value:'',label:'Choose later'},...['HOT','WARM','COLD','FROZEN','NEGOTIATION','SALE_PENDING','LOST']],'')}
 ${quickTagFields([],true)}
 ${field('follow_up_ist','Next follow-up / meeting (IST)','','datetime-local',false,true)}
 <details class="wide entry-extra"><summary>Custom tags</summary><div class="fields">
 ${field('tags','Tags (comma separated)')}
 </div></details>
 <details class="wide entry-extra"><summary>More customer details</summary><div class="fields">
 ${field('contact','Contact person')}${field('email','Email','','email')}${field('city','City / state')}
 ${field('industry','Business type')}${field('website','Website')}${field('budget','Budget')}
 ${textArea('requirement','Client requirements')}</div></details>
 <details class="wide entry-extra"><summary>Conversation or recording (optional)</summary><div class="fields">
 ${checked('conversation','A conversation actually took place')}
 <label class="wide">Audio recording (optional, up to 12 MB)<input type="file" name="recording" accept="audio/*,.m4a,.amr,.3gp,.wav,.mp3"></label>
 ${checked('record_consent','All participants were informed and recording permission is documented')}
 </div></details>
 </div><div class="actions"><button class="primary">Save customer</button></div></form>

 </section>`;
}
async function loadHomeDesk(){
 const root=app.querySelector('[data-desk-root]');if(!root)return;
 try{
  const d=await api('/workday');if(!root.isConnected)return;
  root.querySelector('[data-desk-stats]').innerHTML=deskStats(d);
  root.querySelector('[data-desk-stages]').innerHTML=deskStagePanel(d);
  root.querySelector('[data-desk-activity]').innerHTML=deskActivity(d);
 }catch{if(root.isConnected)root.innerHTML='<p role="alert">Overview unavailable. Refresh to retry.</p>'}
}
async function workspaceHome(){
 const owner=me.id;
 if(me.role==='ASSOCIATE'){
  layout(`<div data-onboarding-slot></div>`+title('My overview','Your saved customers and daily activity.',button('Add customer','nav:entry','primary'))+`<div data-desk-root><div data-desk-stats></div><div data-desk-stages></div><div data-desk-filter></div><div data-desk-activity></div></div><section class="card"><h2>Main options</h2><div class="home-actions">${button('Add customer','nav:entry','primary')}${button('Import sheet','nav:importsheet')}${button('My records','nav:datasheet')}${button('Follow-ups','nav:reminders')}${button('My productivity','nav:productivity')}</div></section>`);
  const slot=app.querySelector('[data-onboarding-slot]');
  loadHomeDesk();
  api('/onboarding').then(guide=>{
   if(!slot?.isConnected||me?.id!==owner||page!=='workspace'||guide.saved||guide.dismissed)return;
   slot.innerHTML=`<section class="onboarding-guide"><div class="row spread"><h2>Welcome, ${E(me.name.split(' ')[0])}</h2>${button('Hide guide','dismissonboarding')}</div><p>Start with three simple steps.</p><ol><li>Confirm your reporting manager in My profile. ${button('Open profile','nav:profile')}</li><li>Enter the customer number and name.</li><li>Write your notes and press Save customer.</li><li>Open My records to see your saved entry.</li></ol></section>`;
  }).catch(()=>{});
  return;
 }
 const actions=[
  ...(canAudit()?[button('Command centre','nav:command','primary')]:[]),
  button('Customer records','nav:datasheet'),...(me.role!=='ASSOCIATE'?[button('Activity history','nav:activity')]:[]),
  ...(isHigh()?[button('Team & users','nav:team')]:[]),
  ...(canWrite()?[button('Add customer','nav:entry')]:[])
 ];
 layout(title('Workspace overview','Welcome, '+me.name.split(' ')[0]+' · '+human(me.role))+
 `<div data-desk-root><div data-desk-stats></div><div data-desk-stages></div><div data-desk-filter></div><div data-desk-activity></div></div>
 <section class="card home-panel"><h2>Main options</h2><div class="home-actions">${actions.join('')}</div></section>`);
 loadHomeDesk();
}
async function entryPage(mode='lead'){
 recordRoute(mode==='lead'?{kind:'page',key:'entry'}:{kind:'entry',mode});
 if(!canWrite())return go('workspace');
 if(!['lead','conversation','recording'].includes(mode))mode='lead';
 page='entry';
 const tags=await api('/tag-catalog').catch(()=>null);
 configuredTags=tags?.filter(t=>t.active).map(t=>t.name)||null;
 layout(title(mode==='lead'?'Add lead':mode==='recording'?'Upload recording':'Log conversation',
  'Enter details below. Saved records appear in your data sheet.',button('Workspace home','nav:workspace'))+
  `<div class="flow-switch" aria-label="Entry type">
  ${[['lead','Lead'],['conversation','Conversation'],['recording','Recording']].map(([k,t])=>button(t,'entrymode:'+k,k===mode?'primary':'')).join('')}</div>`+entryComposer({},mode));
}
let sheetTab='leads',sheetOffset=0;
async function dataSheet(){
 page='datasheet';
 const leadTab=sheetTab==='leads';
 const data=await api(leadTab?'/leads?'+new URLSearchParams({offset:sheetOffset}):'/calls?'+new URLSearchParams({offset:sheetOffset}));
 const mine=me.role==='ASSOCIATE';
 const rows=leadTab?data.rows.map(l=>[E(l.business),`<span class="num">${E(l.phone)}</span>${contactActions(l,true)}`,pill(l.status),arr(l.tags).map(t=>`<span class="tag">${E(t)}</span>`).join(''),...(mine?[]:[E(l.owner_name||'Unassigned')]),button('Open','lead:'+l.id)]):
 data.rows.map(c=>[E(c.business),E(fmt(c.started_at)),pill(c.outcome||c.phase),E(c.recording_name?'Attached':'—'),...(mine?[]:[E(c.agent||'—')]),button('Open','call:'+c.id)]);
 layout(title(me.role==='ASSOCIATE'?'My data sheet':'Data sheets','Records shown are limited to your account permissions.',
  canWrite()?button('Add customer','entrymode:lead','primary'):'')+
  `<section class="card"><div class="flow-switch">${button('Leads','sheettab:leads',leadTab?'primary':'')}${button('Conversations','sheettab:conversations',!leadTab?'primary':'')}</div>
  <p class="muted">${E(data.total)} records · Page ${Math.floor(sheetOffset/50)+1}</p>
  ${leadTab?customerRecords(data.rows,{showOwner:!mine}):table(['Customer','Date','Outcome','Recording',...(mine?[]:['Associate']),''],rows)}
  <div class="actions">${sheetOffset?button('Previous','sheetpage:previous'):''}${sheetOffset+50<data.total?button('Next','sheetpage:next'):''}</div></section>`);
}
let teamChatId=null,teamChatLoadingId=null,teamChatRequest=0;
async function refreshTeamChat(){
 const root=app.querySelector('[data-team-chat-list]');if(!root||!teamChatId||teamChatLoadingId===teamChatId)return;
 const team=teamChatId,request=++teamChatRequest;teamChatLoadingId=team;
 try{const rows=await api('/team-messages?team_id='+team);if(!root.isConnected||team!==teamChatId)return;
  root.innerHTML=rows.map(r=>`<article class="entry"><b>${E(r.kind==='NOTICE'?'Notice · ':'')}${activityActor(r.actor_id)}</b><p>${E(r.body)}</p><small>${E(fmt(r.created_at))}</small></article>`).join('')||'<p>No team messages yet.</p>';
 }catch{if(root.isConnected&&team===teamChatId)root.textContent='Messages unavailable. Retry shortly.'}finally{if(request===teamChatRequest)teamChatLoadingId=null}
}
setInterval(()=>{if(!document.hidden)refreshTeamChat()},15000);
async function teamSpace(){
 page='teamspace';
 const [ts,us]=await Promise.all([api('/teams'),api('/users')]);
 workMembers=us;
 const visible=me.role==='ASSOCIATE'?us.filter(u=>u.id===me.id):us;
 teamChatId=me.role==='ADMIN'?(ts[0]?.id||null):me.team_id;
 layout(title('My team','Team information and tools available to your role.',
   isHigh()?button('Manage teams & accounts','nav:team','primary'):'')+
 `<section class="card"><h2>Teams</h2>${ts.map(t=>`<div class="entry"><b>${E(t.name)}</b></div>`).join('')||'<p>No team assigned.</p>'}</section>
 <section class="card"><h2>Team members</h2>${table(['Employee ID','Name','Role','Team','Status',''],visible.map(u=>[E(employeeCode(u.id)),E(u.name),E(human(u.role)),E(ts.find(t=>t.id===u.team_id)?.name||'—'),E(u.active?'Active':'Disabled'),...(['ADMIN','MANAGER','TL'].includes(me.role)?[button('View profile','employeeprofile:'+u.id)]:[])]))}</section>
 <section class="card"><h2>Team lead board</h2><p class="muted">Open the lead directory to filter and review records within your access.</p>${button('Open lead board','nav:pipeline','primary')}</section>
 <section class="card work-board"><h2>Assignments & messages</h2>
 <p class="muted">Personal assignments, team updates and supervisor discussions.</p>
 <div data-work-compose></div>
 <div data-work-list class="work-list" role="region" aria-label="Assignments and replies" tabindex="0"></div></section>
 <section class="card"><h2>Team messages & notices</h2>
 ${me.role==='ADMIN'?select('chat_team','Team',ts.map(t=>({value:t.id,label:t.name})),teamChatId):''}
 ${me.role!=='AUDITOR'?`<form data-form="teamchat"><div class="fields">${textArea('body','Message','',true)}
 ${isHigh()||me.role==='TL'?select('kind','Post as',['MESSAGE','NOTICE'],'MESSAGE'):''}</div><button class="primary">Send to team</button></form>`:''}
 <div data-team-chat-list class="customer-records" role="region" aria-label="Team messages" tabindex="0"></div></section>
 <section class="card"><h2>Team actions</h2><div class="flow-grid">
 ${me.role!=='ASSOCIATE'&&me.role!=='AUDITOR'?flowTile('Team activity','Review targets and productivity','nav:productivity','◷'):''}
 ${isHigh()||me.role==='TL'?flowTile('Lead allocation','Assign leads to team members','nav:allocation','⇄'):''}
 ${isHigh()?flowTile('Team & users',me.role==='MANAGER'?'Onboard associates and select their team leader':'Create teams and manage access','nav:team','♟'):''}
 ${flowTile('Follow-ups','Review scheduled next steps','nav:reminders','◉')}</div></section>`);refreshTeamChat();renderWorkComposer();refreshWorkBoard();
}
async function reportingPanel(){
 const root=app.querySelector('[data-reporting-panel]');if(!root)return;
 try{
  const rows=await api('/reporting-assignments');if(!root.isConnected)return;
  const r=rows.find(x=>x.employee_id===me.id);
  root.innerHTML=`<section class="reporting-card"><h3>Reporting line</h3><div class="profile-grid"><div><small>Manager</small><b>${E(r?.manager_name||'Not assigned')}</b></div><div><small>Team leader</small><b>${E(r?.tl_name||'Not assigned')}</b></div></div><p class="muted">Your administrator maintains these assignments.</p></section>`;
 }catch{if(root.isConnected)root.textContent='Reporting details are currently unavailable.'}
}
function reportingOptions(role,team){
 const choices=r=>[{value:'',label:'Select '+(r==='MANAGER'?'manager':'team leader')},...users.filter(u=>u.active&&u.role===r&&String(u.team_id)===String(team)).map(u=>({value:u.id,label:u.name+' · '+employeeCode(u.id)}))];
 return {manager:choices('MANAGER'),tl:choices('TL')};
}
function reportingFields(team,role,manager='',tl=''){
 const o=reportingOptions(role,team);
 return select('manager_id','Reporting manager',o.manager,manager,role==='ASSOCIATE')+select('tl_id','Team leader',o.tl,tl,role==='ASSOCIATE');
}
async function editReporting(id){
 const target=users.find(u=>u.id===Number(id));if(!target)return;
 const rows=await api('/reporting-assignments'),r=rows.find(x=>x.employee_id===target.id);
 const d=document.createElement('dialog');d.className='portal-dialog assignment-dialog';
 d.innerHTML=`<form><div class="row spread"><h2>Reporting line</h2><button type="button" data-close aria-label="Close">×</button></div><p>${E(target.name)} · ${E(employeeCode(target.id))}</p><div class="fields">${reportingFields(target.team_id,target.role,r?.manager_id,r?.tl_id)}</div><div class="actions"><button class="primary">Save assignments</button><button type="button" data-close>Cancel</button></div></form>`;
 document.body.append(d);d.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>d.close());
 d.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=formData(e.target);try{await api('/admin/reporting-assignments/'+id,'POST',b);d.close();notify('Reporting assignments saved');await team()}catch(err){notify(err.message)}};
 d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
}
function profilePage(){
 page='profile';
 const team=teams.find(t=>t.id===me.team_id);
 layout(title('My profile','Your account and preferences.')+
 `<section class="card profile-panel"><h2>Account details</h2><div class="profile-grid">
 ${[['Employee ID',employeeCode(me.id)],['Name',me.name],['Username',me.username],['Role',human(me.role)],['Team',team?.name||'Not assigned'],['Email',me.email||'Not registered']].map(([k,v])=>`<div><small>${E(k)}</small><b>${E(v)}</b></div>`).join('')}
 </div><p class="muted">Contact your administrator to update your account details.</p>
 <div data-profile-preference></div><div data-reporting-panel></div><div class="home-actions">${button('Change password','nav:settings')}${button('Sign-in activity','nav:loginactivity')}${button('Notifications','nav:notifications')}<button type="button" data-install>Install app</button>${button('Sign out','logout','danger')}</div></section>`);reportingPanel();profilePreferencePanel();
}

let configuredTags=null,tagsLoaded=false;
// One fetch for the whole session. Every screen that shows tags awaits this, so
// the administrator's catalogue reaches all of them instead of the two pages
// that happened to load it themselves.
async function ensureTags(){
 if(tagsLoaded)return configuredTags;
 tagsLoaded=true;
 try{const rows=await api('/tag-catalog');configuredTags=rows?.filter(t=>t.active).map(t=>t.name)||null}catch{configuredTags=null}
 return configuredTags;
}
async function workday(){page='workday';const [d,tagRows]=await Promise.all([api('/workday'),api('/tag-catalog').catch(()=>null)]);tagsLoaded=true;configuredTags=tagRows?.filter(t=>t.active).map(t=>t.name)||null;const own=me.role==='ASSOCIATE';deskFilter='';layout(title(own?'My sales desk':'Daily sales activity',d.day+' · India Standard Time',`<span class="sync-label" data-sync>Synced just now</span>`)+`<div data-desk-root><div data-desk-cross-device></div>${own?presencePanel():''}<div data-desk-stats>${deskStats(d)}</div><div class="desk-layout"><div><section class="card"><h2>Customer actions</h2><p class="muted">Choose an action to open the entry form or your saved records.</p><div class="flow-actions">${canWrite()?button('Add customer','entrymode:lead','primary'):''}${button('Open data sheet','nav:datasheet')}</div></section><div data-desk-filter></div><div data-desk-activity>${deskActivity(d)}</div></div><div><div data-desk-stages>${deskStagePanel(d)}</div>${!own&&(isHigh()||me.role==='TL')?`<section class="card"><h2>Daily targets</h2>${d.agents.map(a=>`<form data-form="dailygoal:${a.id}" class="goal-form">${field('target',a.name,a.target,'number',true)}<button>Update target</button></form>`).join('')}</section>`:''}<section class="card"><h2>Workspace actions</h2>${canWrite()?button('Add customer entry','entrynew'):''}${button('Follow-ups','nav:reminders')}${button('Enable browser alerts','enablealerts')}${button('Enable background alerts','enablepush')}${button('Notifications','nav:notifications')}</section></div></div></div>`)}
async function deskStage(k){deskFilter=k;for(const b of app.querySelectorAll('[data-action^="deskstage:"]'))b.classList.toggle('selected',b.dataset.action==='deskstage:'+k);const root=app.querySelector('[data-desk-filter],[data-command-filter]');if(!root)return;const d=await api('/leads?status='+encodeURIComponent(k)+'&limit=50');if(!root.isConnected||deskFilter!==k)return;root.innerHTML=`<section class="card"><div class="row spread"><h2>${E(human(k))} · ${E(d.total)} leads</h2>${button('Close','deskclear')}</div>${table(['Customer','Number','Status',''],d.rows.map(l=>[E(l.business),E(l.phone),pill(l.status),button('Review','lead:'+l.id)]))}</section>`;root.scrollIntoView({block:'nearest'});}
async function pollDesk(){if(!me||document.hidden||deskPollBusy)return;const root=app.querySelector('[data-desk-root]');if(!root)return;deskPollBusy=true;const label=app.querySelector('[data-sync]');try{const d=await api('/workday');if(!root.isConnected)return;root.querySelector('[data-desk-stats]').innerHTML=deskStats(d);root.querySelector('[data-desk-stages]').innerHTML=deskStagePanel(d);root.querySelector('[data-desk-activity]').innerHTML=deskActivity(d);if(me.role==='ASSOCIATE'){const notice=root.querySelector('[data-desk-cross-device]'),remote=d.active.find(c=>c.agent_id===me.id);if(notice)notice.innerHTML=(remote?.id||null)!==(openCall?.id||null)?`<section class="card" role="status"><b>Call record changed on another device.</b><p class="muted">Reload the sales desk to resume the latest server record. Unsaved notes are not replaced automatically.</p>${button('Sync sales desk','nav:workday')}</section>`:''}if(label)label.textContent=syncDescription()+new Date().toLocaleTimeString();}catch{if(label?.isConnected)label.textContent='Sync unavailable — retrying'}finally{deskPollBusy=false}}
setInterval(pollDesk,8000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollDesk()});
let draftTimer,draftPending=Promise.resolve(),draftDirty=false;
async function flushDraft(){const f=app.querySelector('form[data-form^="disposition:"]');if(f&&draftDirty)await saveDraft(f);else await draftPending.catch(()=>{})}
function callDetails(){const f=app.querySelector('form[data-form^="quicklead:"]');return f?formData(f):undefined}
function saveDraft(f){clearTimeout(draftTimer);if(!f?.isConnected)return Promise.resolve();const id=f.dataset.form.split(':')[1],b=formData(f);b.duration=Number(b.duration);b.customer_details=callDetails();const indicator=f.querySelector('[data-save-state]');draftDirty=false;if(indicator)indicator.textContent='Saving…';draftPending=draftPending.catch(()=>{}).then(()=>api('/calls/'+id+'/notes','POST',b)).then(()=>{if(indicator)indicator.textContent='Saved to server · '+new Date().toLocaleTimeString()}).catch(e=>{draftDirty=true;if(indicator)indicator.textContent='Not saved — retry';throw e});return draftPending}
app.addEventListener('input',e=>{const f=e.target.closest('form[data-form^="disposition:"],form[data-form^="quicklead:"],form[data-form^="notes:"]');if(!f)return;const d=app.querySelector('form[data-form^="disposition:"]');if(!d)return;draftDirty=true;clearTimeout(draftTimer);const indicator=d.querySelector('[data-save-state]');if(indicator)indicator.textContent='Unsaved changes…';draftTimer=setTimeout(()=>saveDraft(d).catch(()=>{}),1000)});
app.addEventListener('change',e=>{const f=e.target.closest('form[data-form^="disposition:"]');if(!f)return;if(e.target.name==='classification'){const t=f.elements.tags;const vals=t.value.split(',').map(x=>x.trim()).filter(x=>x&&!statuses.includes(x.toUpperCase()));if(e.target.value)vals.push(e.target.value);t.value=vals.join(', ')}if(e.target.name==='outcome'&&e.target.value!=='CONNECTED'){f.elements.classification.value='';f.elements.tags.value=f.elements.tags.value.split(',').map(x=>x.trim()).filter(x=>x&&!statuses.includes(x.toUpperCase())).join(', ')}for(const b of f.querySelectorAll('[data-action^="deskclass:"]'))b.classList.toggle('selected',b.dataset.action==='deskclass:'+f.elements.classification.value);saveDraft(f).catch(()=>{})});
async function uploadRecording(id,file,status){if(!file||file.size<1||file.size>12*1024*1024)throw new Error('Select an audio recording up to 12 MB');const ext=file.name.split('.').pop().toLowerCase(),types={m4a:'audio/mp4',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',webm:'audio/webm',aac:'audio/aac',amr:'audio/amr','3gp':'audio/3gpp'};const type=types[ext]||file.type;const upload_id=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');let offset=0;while(offset<file.size){const part=new Uint8Array(await file.slice(offset,offset+384*1024).arrayBuffer());let binary='';for(let i=0;i<part.length;i+=8192)binary+=String.fromCharCode(...part.subarray(i,i+8192));const r=await api('/calls/'+id+'/recording-chunk','POST',{upload_id,total:file.size,offset,type,name:file.name,data:btoa(binary)});offset=r.received;if(status)status.textContent=Math.round(offset/file.size*100)+'% saved';if(offset===file.size&&!r.complete)throw new Error('Upload completion not confirmed')} }
let playbackUrl;async function loadRecording(id,el){let offset=0,total=null,parts=[],type='audio/mpeg';while(total===null||offset<total){const r=await fetch('/api/calls/'+id+'/recording',{headers:{Range:'bytes='+offset+'-'+(offset+1024*1024-1)}});if(!r.ok)throw new Error('Recording unavailable');const range=r.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);type=r.headers.get('content-type')||type;const data=await r.arrayBuffer();if(!data.byteLength)throw new Error('Empty audio response');parts.push(data);if(!range){total=data.byteLength;offset=total}else{total=Number(range[3]);offset=Number(range[2])+1}if(total>12*1024*1024)throw new Error('Recording exceeds playback limit');el.textContent='Loading '+Math.round(offset/total*100)+'%'}if(playbackUrl)URL.revokeObjectURL(playbackUrl);playbackUrl=URL.createObjectURL(new Blob(parts,{type}));const audio=el.closest('.card').querySelector('audio');audio.src=playbackUrl;el.textContent='Recording loaded';await audio.play().catch(()=>{})}
async function showBrowserAlert(tag){
 if(!('Notification' in window)||Notification.permission!=='granted')return false;
 const options={body:'A workspace alert is available. Open BI Sales to review it.',tag};
 try{
  const registration='serviceWorker' in navigator?await navigator.serviceWorker.getRegistration():null;
  if(registration&&typeof registration.showNotification==='function'){await registration.showNotification('BI Sales',options);return true}
  new Notification('BI Sales',options);return true;
 }catch{return false}
}
async function enableAlerts(){
 if(!('Notification' in window)){notify('Browser notifications unavailable. Your portal inbox still works.');return}
 const result=await Notification.requestPermission();
 if(result!=='granted'){notify('Browser permission not granted. Your portal inbox still works.');return}
 const shown=await showBrowserAlert('bi-permission-test');
 notify(shown?'Browser test alert sent.':'Permission granted. This browser could not display the test alert.',shown?'ok':'bad');
 await pollAlerts();
}
async function workdayIfCurrent(){if(page==='workday')await workday()}
let seenAlerts=new Set(),alertOwner=null,alertsLoaded=false;async function pollAlerts(){if(!me||(typeof navigator!=='undefined'&&!navigator.onLine))return;try{const owner=me.id;if(soundOwner!==owner){try{const p=await api('/notification-preferences');if(me?.id!==owner)return;soundEnabled=p.sound_enabled;soundOwner=owner}catch{}}if(alertOwner!==owner){seenAlerts.clear();alertsLoaded=false;alertOwner=owner}const rows=await api('/notifications');if(me?.id!==owner)return;for(const r of rows){if(!r.seen&&!seenAlerts.has(r.id)&&alertsLoaded){if(soundOwner===owner&&soundEnabled)playNotificationTone();notify('New BI Sales alert — open Notifications.');await showBrowserAlert('bi-'+r.id);}seenAlerts.add(r.id)}alertsLoaded=true;const count=await api('/notifications/count');if(me?.id===owner)updateUnread(count.unread)}catch(e){if(e.status===401)expiredWorkspace()}}setInterval(pollAlerts,15000);window.addEventListener('online',pollAlerts);


async function tagCatalogPage(){const rows=await api('/tag-catalog');layout(title('Tag catalogue','Create quick tags for the sales desk. Existing records are not changed.')+`<section class="card"><form data-form="tagcatalog" class="row">${field('name','Tag name','','text',true)}${checked('active','Enabled',true)}<button class="primary">Save tag</button></form><h3>Current tags</h3>${rows.map(r=>`<form data-form="tagcatalog" class="row entry"><input type="hidden" name="name" value="${E(r.name)}"><b>${E(r.name)}</b>${checked('active','Enabled',!!r.active)}<button>Save</button></form>`).join('')}</section>`)}
async function workRules(){const day=new Date(Date.now()+19800000).toISOString().slice(0,10),rows=await api('/workday-exceptions?day='+day);layout(title('Workday exceptions','Document approved absences or exceptional workdays. Activity alerts are skipped for these dates.')+`<section class="card"><form data-form="workrules"><div class="fields">${select('agent_id','Associate',users.filter(u=>u.active&&u.role==='ASSOCIATE').map(u=>({value:u.id,label:u.name})),null,true)}${field('day','Date (IST)',day,'date',true)}${textArea('reason','Approved exception reason','')}${checked('clear','Remove existing exception instead')}</div><button class="primary">Save exception</button></form><h3>Today’s exceptions</h3>${table(['Associate','Date','Reason'],rows.map(r=>[E(r.name),E(r.day),E(r.reason)]))}</section>`)}
async function commandCentre(){const [c,d]=await Promise.all([api('/command-centre'),api('/workday')]);layout(title('Management command centre','Today · IST · server-confirmed records',`<span data-command-sync class="sync-label">Synced just now</span>`)+`<div data-productivity-live></div><div class="metrics" data-command-metrics>${commandMetrics(c,d)}</div><div class="desk-layout"><div data-command-team>${deskActivity(d)}</div><div><div data-command-stages>${deskStagePanel(d)}</div><section class="card"><h2>Review and resolve</h2><div class="actions">${button('Team chat','nav:teamchat','primary')}${button('Review assignments','nav:auditassign')}${button('Daily targets','nav:workday')}${button('Follow-ups','nav:reminders')}${me.role!=='AUDITOR'?button('Revenue & handover','nav:revenue'):''}</div></section></div></div><div data-command-filter></div>`)}
function commandMetrics(c,d){return [['Connected today',(d.team_totals||[]).reduce((n,a)=>n+a.connected,0)+' / '+(d.team_totals||[]).reduce((n,a)=>n+a.target,0)],['Open calls',c.open_calls],['Pending audits',c.pending_audits],['Overdue callbacks',c.overdue],['Sales awaiting approval',c.pending_sales],['No calls logged',d.agents.filter(a=>a.attempts===0&&!a.excused).length]].map(([k,v])=>`<div class="metric"><small>${E(k)}</small><strong>${E(v)}</strong></div>`).join('')}
let commandBusy=false;async function refreshCommand(){if(!me||page!=='command'||document.hidden||commandBusy)return;const root=app.querySelector('[data-command-metrics]');if(!root)return;commandBusy=true;try{const [c,d]=await Promise.all([api('/command-centre'),api('/workday')]);if(!root.isConnected)return;root.innerHTML=commandMetrics(c,d);app.querySelector('[data-command-team]').innerHTML=deskActivity(d);app.querySelector('[data-command-stages]').innerHTML=deskStagePanel(d);app.querySelector('[data-command-sync]').textContent=syncDescription()+new Date().toLocaleTimeString()}catch{if(root.isConnected)app.querySelector('[data-command-sync]').textContent='Sync unavailable — retrying'}finally{commandBusy=false}}
setInterval(refreshCommand,8000);
async function revenuePage(){const [rows,pending]=await Promise.all([api('/revenue'),isHigh()?api('/revenue/pending'):Promise.resolve([])]);layout(title('Revenue & handover','Approved project value, recorded collections and operational handover')+`${isHigh()?`<section class="card"><h2>Sales awaiting approval</h2>${pending.map(r=>`<div class="entry row spread"><span>${E(r.business)} · ${E(r.agent)}</span>${button('Review sale','sale:'+r.id,'primary')}</div>`).join('')||'<p class="muted">No pending sale requests.</p>'}</section>`:''}<div class="metrics">${[['Approved value',rows.reduce((n,r)=>n+r.amount_paise,0)],['Recorded receipts',rows.reduce((n,r)=>n+Number(r.received),0)],['Outstanding',rows.reduce((n,r)=>n+r.amount_paise-Number(r.received),0)]].map(([k,v])=>`<div class="metric"><small>${E(k)}</small><strong>${E(money(v))}</strong></div>`).join('')}</div><p class="muted">Latest 200 accessible sales. Recorded receipts require manager verification; they are not bank integrations. Existing commission and payout policies are unchanged.</p>${rows.map(r=>`<section class="card"><div class="row spread"><h2>${E(r.business)}</h2>${pill(r.handover_status||'PENDING')}</div><p>${E(r.agent)} · Project ${E(money(r.amount_paise))} · Received ${E(money(r.received))} · Balance ${E(money(r.amount_paise-Number(r.received)))}</p><details><summary>Payment and handover details</summary><div data-revenue-detail="${r.id}"></div><button type="button" data-revenue-load="${r.id}">Load payment history</button>${isHigh()?`<div class="grid2"><form data-form="clientpayment:${r.id}"><h3>Record payment</h3>${field('amount','Received amount (₹)','','number',true)}${field('reference','Bank / receipt reference','','text',true)}<button class="primary">Save receipt</button></form><form data-form="handover:${r.id}"><h3>Project handover</h3>${select('status','Handover status',['PENDING','READY','HANDED_OVER'],r.handover_status||'PENDING')}${field('recipient','Receiving team / person',r.recipient||'','text',true)}${textArea('requirements','Confirmed scope and handover notes',r.requirements||'')}<button class="primary">Save handover</button></form></div>`:''}</details></section>`).join('')||'<section class="card">No approved sales yet. Approved sales appear after a manager verifies a sale request.</section>'}`)}
async function auditAssignments(){const rows=await api('/audit-assignments'),supervisor=isHigh()||me.role==='TL';layout(title('Review assignments','Assign completed calls to an independent team auditor.')+`<section class="card">${rows.map(r=>`<div class="entry"><div class="row spread"><b>${E(r.business)}</b>${button('Review call','call:'+r.id)}</div><p>${E(r.agent)} · ${E(fmt(r.ended_at))} · ${r.recording_name?'Recording attached':'No recording'}</p><p>Reviewer: ${E(r.reviewer||'Unassigned')}</p>${supervisor?`<form data-form="auditassign:${r.id}" class="row">${select('auditor_id','Assign auditor',users.filter(u=>u.active&&u.role==='AUDITOR').map(u=>({value:u.id,label:u.name})),r.auditor_id,true)}<button>Assign</button></form>`:''}</div>`).join('')||'<div class="empty">No pending reviews.</div>'}</section>`)}
app.addEventListener('click',async e=>{const hist=e.target.closest('[data-history-load]');if(hist){try{const l=await api('/leads/'+hist.dataset.historyLoad);const target=hist.parentElement.querySelector('[data-history-result]');target.innerHTML=table(['Date','Outcome','Classification','Duration'],l.calls.filter(c=>c.phase==='DONE').slice(0,20).map(c=>[E(fmt(c.started_at)),pill(c.outcome),pill(c.classification||'—'),E((c.duration??0)+' s')]));}catch(e){notify(e.message,'bad')}return}const rev=e.target.closest('[data-revenue-load]');if(rev){try{const d=await api('/revenue/'+rev.dataset.revenueLoad);const el=rev.parentElement.querySelector('[data-revenue-detail]');el.innerHTML=table(['Amount','Reference','Received'],d.payments.map(p=>[E(money(p.amount_paise)),E(p.reference),E(fmt(p.received_at))]));}catch(e){notify(e.message,'bad')}}});
app.addEventListener('change',e=>{if(e.target.name==='outcome'){const form=e.target.closest('form');const hint=form?.querySelector('[data-outcome-hint]');if(hint)hint.textContent=e.target.value==='CONNECTED'?'Connected: choose a classification and enter both voices.':'Unsuccessful: enter the actual reason in remarks. Do not invent a conversation.'}});
// Optional private Supabase Broadcast. Authenticated APIs remain authoritative.
let liveSocket=null,liveJoined=false,liveOwner=null,liveHeartbeat=null,liveRenew=null,liveConnectBusy=false,liveLast=0;
function disconnectLive(){clearInterval(liveHeartbeat);clearTimeout(liveRenew);if(liveSocket){const sock=liveSocket;liveSocket=null;sock.close()}liveJoined=false;liveOwner=null}
async function connectLive(){if(!me||liveConnectBusy||typeof WebSocket==='undefined')return;const owner=me.id;liveConnectBusy=true;try{const c=await api('/realtime/channel');if(me?.id!==owner||!c.enabled)return;disconnectLive();liveOwner=owner;const topic='realtime:'+c.topic;const endpoint=new URL('/realtime/v1/websocket',c.url);endpoint.protocol='wss:';endpoint.searchParams.set('apikey',c.key);endpoint.searchParams.set('vsn','2.0.0');const ws=liveSocket=new WebSocket(endpoint);let ref=1;ws.onopen=()=>{ws.send(JSON.stringify(['1','1',topic,'phx_join',{config:{private:true,broadcast:{ack:false,self:false},presence:{enabled:false,key:''},postgres_changes:[]},access_token:c.key}]));liveHeartbeat=setInterval(()=>{if(ws.readyState===1)ws.send(JSON.stringify([null,String(++ref),'phoenix','heartbeat',{}]))},20000)};ws.onmessage=e=>{if(liveSocket!==ws||me?.id!==owner)return;let msg;try{msg=JSON.parse(e.data)}catch{return}if(!Array.isArray(msg))return;const [,id,channel,event,payload]=msg;if(channel!==topic)return;if(event==='phx_reply'&&id==='1'){liveJoined=payload?.status==='ok';if(!liveJoined)ws.close();else{pollDesk();refreshCommand();refreshProductivity();refreshLiveLists()}return}if(event==='broadcast'&&payload?.event==='refresh'&&Date.now()-liveLast>1000){liveLast=Date.now();pollDesk();refreshCommand();pollAlerts();refreshProductivity();refreshLiveLists()}};ws.onerror=()=>ws.close();ws.onclose=()=>{if(liveSocket!==ws)return;disconnectLive();if(me?.id===owner)liveRenew=setTimeout(connectLive,30000)};liveRenew=setTimeout(()=>{disconnectLive();connectLive()},Math.max(30000,c.expires-Date.now()-60000))}catch{}finally{liveConnectBusy=false}}
function syncDescription(){return liveJoined?'Realtime channel · updated ':'Auto-sync · '}
async function enablePush(){if(!('serviceWorker'in navigator)||!('PushManager'in window)||!('Notification'in window))return notify('Background notifications are unavailable in this browser. Email still works.');const c=await api('/push/config');if(!c.enabled)return notify('Background alerts are not configured. Contact your administrator.');const permission=await Notification.requestPermission();if(permission!=='granted')return notify('Notification permission not granted.');const reg=await navigator.serviceWorker.ready;let sub=await reg.pushManager.getSubscription();const key=Uint8Array.from(atob(c.publicKey.replace(/-/g,'+').replace(/_/g,'/')+'='),x=>x.charCodeAt(0));if(sub){const existing=new Uint8Array(sub.options.applicationServerKey||[]);if(existing.length!==key.length||existing.some((v,i)=>v!==key[i])){await sub.unsubscribe();sub=null}}if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});await api('/push/subscribe','POST',sub.toJSON());notify('Background notifications enabled on this device.')}
async function disablePush(){if(!('serviceWorker'in navigator))return;const reg=await navigator.serviceWorker.getRegistration();const sub=await reg?.pushManager?.getSubscription();if(sub){await api('/push/unsubscribe','POST',{endpoint:sub.endpoint});await sub.unsubscribe()}notify('Background notifications disabled.')}

// Productivity and cross-device session updates. Only server-confirmed state is displayed.
let unreadCount=0,productivityDay='',presenceBusy=false,productivityBusy=false,listBusy=false;
const todayIST=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
function updateUnread(n){unreadCount=n;for(const el of app.querySelectorAll('[data-unread-count]')){el.hidden=!n;el.textContent=n>99?'99+':String(n)}}
function expiredWorkspace(){if(!me)return;disconnectLive();me=null;openCall=null;unreadCount=0;productivityDay='';login('Session expired or revoked on another device. Please sign in again.')}
function presencePanel(){return `<section class="card presence-card"><div class="row spread"><div><h2>My availability</h2><p class="muted" data-presence-label>Checking server status…</p></div>${button('My productivity','nav:productivity')}</div><div class="actions">${['AVAILABLE','ON_BREAK','BUSY','OFF_DUTY'].map(s=>button(human(s),'prodstatus:'+s)).join('')}</div><small>Set your availability explicitly. Recent browser signals are not attendance or phone-connection proof.</small></section>`}
async function refreshPresence(){if(!me||presenceBusy||document.hidden)return;presenceBusy=true;const owner=me.id;try{const r=await api('/productivity/heartbeat','POST',{});if(me?.id!==owner)return;updateUnread(r.unread);for(const el of app.querySelectorAll('[data-presence-label]'))el.textContent=human(r.availability)+' · '+r.online_devices+' recent device session(s)';for(const b of app.querySelectorAll('[data-action^="prodstatus:"]'))b.classList.toggle('primary',b.dataset.action==='prodstatus:'+r.availability)}catch(e){if(me?.id===owner&&e.status===401)expiredWorkspace();else for(const el of app.querySelectorAll('[data-presence-label]'))el.textContent='Connection unavailable — last status not confirmed'}finally{presenceBusy=false}}
const onlineLabel=a=>a.online_devices?`${a.online_devices} recent device(s)`:'No recent signal';
const goalLabel=a=>a.excused?'Approved exception':a.target===null?'Historical target unavailable':`${a.connected}/${a.target}`;
function productivityRows(d){return table(['Associate','Device signal','Availability','Connected / target','Attempts','Data events','Open record','Daily report',''],d.agents.map(a=>[E(a.name),E(onlineLabel(a))+(a.last_seen?'<br><small>'+E(fmt(a.last_seen))+'</small>':''),pill(a.availability),E(goalLabel(a)),E(a.attempts),E(a.entries),a.open_call?button(Date.now()-Date.parse(a.open_call.started_at)>1800000?'Incomplete > 30m':'Review','call:'+a.open_call.id):'—',E(a.submitted_at?(a.changed_since_submission?'Update needed':'Submitted'):'Not submitted'),button('Details','proddetail:'+a.id)]))}
function productivityOverview(d){return `<div class="metrics">${[['Recent device signal',d.agents.filter(a=>a.online_devices>0).length],['Available',d.agents.filter(a=>a.online_devices>0&&a.availability==='AVAILABLE').length],['Incomplete > 30 min',d.agents.filter(a=>a.open_call&&Date.now()-Date.parse(a.open_call.started_at)>1800000).length],['No completed calls',d.agents.filter(a=>!a.attempts&&!a.excused).length],['No data entered',d.agents.filter(a=>!a.entries&&!a.excused).length],['Daily reports',d.agents.filter(a=>a.submitted_at).length],['Target met',d.agents.filter(a=>a.achievement).length]].map(([k,v])=>`<div class="metric"><small>${E(k)}</small><strong>${E(v)}</strong></div>`).join('')}</div>`}
async function targetReviewPage(){
 page='target-reviews';const rows=await api('/target-reviews');
 layout(title('Target review queue','Review missed targets and record the action taken.',button('Back to productivity','nav:productivity'))+
  `<section class="card"><p class="muted">Unreviewed shortfalls are escalated to administrators after 24 hours at the next scheduled email run. Approved leave and completed targets are excluded from escalation.</p>
  ${rows.map(r=>`<article class="entry"><div class="row spread"><h3>${E(r.name)} · ${E(r.day)}</h3><span class="pill">${r.reviewed_at?'Reviewed':r.escalated?'Escalated':'Awaiting review'}</span></div>
  <p>${E(r.connected)} / ${E(r.target)} connected${r.excused?' · Approved exception':''}</p>
  ${!r.reviewed_at?`<form data-form="targetreview:${E(r.agent_id)}:${E(r.day)}">${textArea('note','Action taken / review notes','',true)}<button class="primary">Record review</button></form>`:''}</article>`).join('')||'<p>No target alerts to review.</p>'}</section>`);
}
async function productivityPage(){page='productivity';productivityDay=productivityDay||todayIST();const d=await api('/productivity?day='+encodeURIComponent(productivityDay));const own=me.role==='ASSOCIATE',a=d.agents[0];layout(title(own?'My productivity':'Team productivity','Daily reports · India Standard Time · server records',`${own?'':button('Target review queue','targetreviews')}<span class="sync-label" data-prod-sync>Updated ${E(fmt(d.as_of))}</span>`)+`<section class="card"><form data-form="proddate" class="goal-form">${field('day','Report date',d.day,'date',true)}<button>View day</button></form><small>Availability and device signals always describe the present, even when viewing past dates.</small></section>${own?presencePanel():''}<div data-prod-metrics>${productivityOverview(d)}</div><section class="card"><h2>${own?'My daily record':'Employee comparison'}</h2><div data-prod-table>${productivityRows(d)}</div></section>${own&&a&&d.day===todayIST()?`<section class="card"><h2>End-of-day submission</h2><p class="muted">Counts are calculated by the server. Complete any open call before submitting. You may update your report after additional calls.</p><form data-form="prodsubmit" class="formgrid">${textArea('notes','Daily summary / blockers',a.notes,true)}<button class="primary">${a.submitted_at?'Update daily report':'Submit daily report'}</button></form></section>`:''}`);refreshPresence()}
async function productivityDetail(id,month){recordRoute({kind:'productivity',id,month});page='productivity-detail';const day=productivityDay||todayIST();const [d,c,awards]=await Promise.all([api('/productivity/detail?agent_id='+id+'&day='+day),api('/productivity/calendar?agent_id='+id+'&month='+encodeURIComponent(month||day.slice(0,7))),api('/productivity/incentives?agent_id='+id)]);layout(title(d.agent.name+' · activity details',day+' IST',button('Back to productivity','nav:productivity'))+`<div class="metrics"><div class="metric"><small>Connected / target</small><strong>${E(goalLabel(d))}</strong></div><div class="metric"><small>Completed attempts</small><strong>${E(d.attempts)}</strong></div><div class="metric"><small>Daily report</small><strong>${d.submitted_at?'Submitted':'Pending'}</strong></div></div><section class="card"><h2>Hourly calling performance (IST)</h2><small>Distinct customers per hour may overlap across hours.</small>${table(['Hour','Completed attempts','Distinct connected'],Array.from({length:24},(_,i)=>{const hour=String(i).padStart(2,'0'),r=d.hours.find(x=>x.hour===hour);return [hour+':00',E(r?.attempts??0),E(r?.connected??0)]}))}</section><section class="card"><h2>Productivity timeline</h2>${table(['Time','Recorded event','Call'],d.timeline.map(r=>[E(fmt(r.created_at)),E(human(r.action)),r.call_id?button('Review','call:'+r.call_id):'—']))}</section><section class="card"><h2>Device sessions</h2><p class="muted">Last signal is not a logout time. Expired or revoked sessions are labelled separately.</p>${table(['First observed','Last observed','Signed out','Status'],d.sessions.map(r=>[E(fmt(r.started_at)),E(fmt(r.last_seen_at)),E(fmt(r.ended_at)),E(human(r.state))]))}</section><section class="card"><h2>Daily submission</h2><p>${E(d.notes||'No summary submitted.')}</p>${d.changed_since_submission?'<p>Activity has changed since submission.</p>':''}</section><section class="card"><h2>Monthly performance calendar</h2><form data-form="prodmonth:${id}" class="goal-form">${field('month','Month',c.month,'month',true)}<button>View month</button></form><div class="performance-calendar">${c.days.map(r=>`<div class="calendar-day ${r.achievement?'achieved':''}"><b>${E(r.day.slice(8))}</b><span>${E(goalLabel(r))}</span><small>${r.submitted_at?'Report saved':'No report'}</small></div>`).join('')}</div><p class="muted">Past targets before tracking began are unavailable; no target achievement is inferred.</p></section><section class="card"><h2>Approved incentives</h2>${table(['Day','Amount','Reason'],awards.map(r=>[E(r.day),E(money(r.amount_paise)),E(r.reason)]))}${isHigh()?`<form data-form="prodaward:${id}" class="formgrid">${field('day','Award day',day,'date',true)}${field('amount','Amount (₹)','','number',true)}${textArea('reason','Reason', '',true)}<button class="primary">Approve incentive</button></form>`:''}<p class="muted">Approval records are not payments.</p></section>`)}
async function refreshProductivity(){if(!me||document.hidden||productivityBusy)return;const root=app.querySelector('[data-prod-table],[data-productivity-live]');if(!root||me.role==='AUDITOR')return;productivityBusy=true;const owner=me.id;try{const d=await api('/productivity?day='+encodeURIComponent(page==='productivity'?productivityDay||todayIST():todayIST()));if(!root.isConnected||me?.id!==owner)return;if(page==='productivity'){root.innerHTML=productivityRows(d);app.querySelector('[data-prod-metrics]').innerHTML=productivityOverview(d);app.querySelector('[data-prod-sync]').textContent=syncDescription()+fmt(d.as_of)}else root.innerHTML=`<section class="card"><div class="row spread"><h2>Employee activity</h2>${button('View productivity','nav:productivity')}</div>${productivityOverview(d)}<small>Recent device signals do not establish attendance.</small></section>`}catch(e){if(e.status===401)expiredWorkspace()}finally{productivityBusy=false}}
// Safe list refreshes only; forms/dialogs and in-progress call drafts are never replaced.
async function refreshLiveLists(){if(!me||document.hidden||listBusy||pending||document.querySelector('dialog[open]')||app.querySelector('form:focus-within'))return;const p=page;const render={leads,pipeline,notifications,calls,audits:calls,floor,reminders}[p],root=app.querySelector('[data-live-list]');if(!render||!root||root.contains(document.activeElement)||openCall&&me.role==='ASSOCIATE')return;listBusy=true;try{await render(root)}catch(e){if(e.status===401)expiredWorkspace()}finally{listBusy=false}}
setInterval(refreshPresence,45000);setInterval(refreshProductivity,12000);setInterval(refreshLiveLists,15000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){refreshPresence();refreshProductivity();pollAlerts();refreshLiveLists()}});
// Tutorial preferences contain no account or CRM data. Tours only explain or
// navigate to permitted screens; they never submit forms or change records.
let tutorialEnabled=false;
try{tutorialEnabled=window.localStorage.getItem('bi-tutorial-enabled')==='true'}catch{}
const clockFormat=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',weekday:'short',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true});
function clockText(date=new Date()){return clockFormat.format(date)+' IST'}
function learningBar(){
 return `<div class="learning-bar" aria-label="Help and time"><time data-bi-clock datetime="${new Date().toISOString()}">${E(clockText())}</time><div class="learning-actions">${me?'':`<button type="button" data-learning="tutorial" aria-pressed="${tutorialEnabled}">Tutorial <span aria-hidden="true">${tutorialEnabled?'On':'Off'}</span></button>`}<button type="button" data-learning="onboarding" aria-haspopup="dialog">Onboarding</button><button type="button" data-learning="decision" aria-haspopup="dialog">Decision tree</button></div></div>`;
}
const guideTips={
 login:['Sign in','Enter your assigned username and password. Use Forgot password if you need a recovery link.'],
 workspace:['Workspace home','Start with Add customer or open your saved records. Your role controls which sections appear.'],
 entry:['Add customer','Enter the number, name and notes. Add tags or an authorized recording when relevant, then save.'],
 datasheet:['Customer records','Review saved entries here. Open a record to see its details and permitted actions.'],
 leads:['Lead directory','Find a customer by searching or filtering. Open the record for details and available actions.'],
 workday:['Daily activity','Review your target and documented activity. Submit the day only after completing open work.'],
 productivity:['Productivity','Review targets and recorded activity for the selected period.'],
 command:['Command centre','Review team totals and open the relevant section to investigate pending work.'],
 team:['Team and users','Manage accounts and teams according to your permissions.'],
 teamspace:['My team','Review your team and the work visible to your role.'],
 profile:['My profile','Review your account details and use Settings to change your password.'],
 notifications:['Notifications','Open alerts here and mark them read after reviewing.'],
 reminders:['Follow-ups','Review scheduled follow-ups and open the related customer record.'],
 audits:['Audit queue','Open a conversation and review its evidence before submitting a score.'],
 auditassign:['Review assignments','Assign eligible conversations to an authorized reviewer.'],
 coaching:['Coaching','Review feedback and acknowledge coaching when requested.'],
 revenue:['Revenue and handover','Review approved sales, receipts and handover records within your permissions.'],
 activity:['Activity history','Review who performed an action, when it happened and the related record.'],
 integrations:['Integration readiness','Check configuration and verification status. Provider delivery needs a controlled test.'],
 settings:['Settings','Manage your password and notification preferences.']
};
function learningTip(key){
 const [heading,detail]=guideTips[key]||['Using this section','Use the available actions to review or update records within your role. Open Onboarding for a guided walkthrough.'];
 return `<section class="learning-tip" data-learning-tip ${tutorialEnabled?'':'hidden'}><b>${E(heading)}</b><p>${E(detail)}</p><button type="button" data-learning="onboarding" aria-haspopup="dialog">Open guided onboarding</button> <button type="button" data-learning="decision" aria-haspopup="dialog">What should I do?</button></section>`;
}
function onboardingSteps(role){
 if(!role)return [
  ['Sign in','Use the username and password provided by your administrator.',''],
  ['Find your workspace','Your home screen and menu show the sections permitted for your role.',''],
  ['Get help','After signing in, open Onboarding for your role or turn on Tutorial for page tips.','']
 ];
 if(role==='ASSOCIATE')return [
  ['Review your profile','Check your account details and notification settings.','profile'],
  ['Add a customer','Enter number, name and notes. Add tags or a consented recording if relevant. Save only when ready.','entry'],
  ['Review saved records','Open your customer records to confirm the entry was saved.','datasheet'],
  ['Track your day','Review your target and submit your daily activity when ready.','workday']
 ];
 if(role==='AUDITOR')return [
  ['Review your profile','Confirm your account and notification preferences.','profile'],
  ['Open the audit queue','Review assigned conversations and available evidence.','audits'],
  ['Review coaching','Check feedback and follow the review process.','coaching']
 ];
 return [
  ['Review your profile','Confirm your account and notification preferences.','profile'],
  ['Review team activity','Open the command centre to check team progress and pending work.','command'],
  ['Review customer records','Open records to check details and management review status.','datasheet'],
  ['Review quality','Review the audit queue and coaching where available.','audits']
 ];
}
// Decision guidance is read-only. Destinations are checked against the signed-in
// navigation, and the server remains responsible for authorization.
function decisionTree(){
 const leaf=(title,steps,target='',roles=null)=>({title,steps,target,roles});
 const branch=(title,choices)=>({title,choices});
 return branch('What do you need to do?',[
  branch('Customer or lead',[
   leaf('Add a new customer',['Open Add customer.','Enter the number, name and conversation notes. Check for an existing record before saving.','Add relevant tags and optional requirements. Save, then confirm the entry in Customer records.'],'entry'),
   leaf('Find an existing customer',['Open the Lead directory.','Search by number or business name and use the status filters.','Open the matching record. Avoid creating a duplicate.'],'leads'),
   leaf('Tag a customer',['Open the customer from My customer records or the Lead directory.','Choose relevant quick tags or enter comma-separated tags in the Tags field. Use Hot, Warm, Cold, Frozen or Negotiation for the customer classification.','Save changes and reopen the record to check the tags. A sale requires management approval.'],'datasheet'),
   leaf('Update notes or tags',['Open Customer records and select the customer.','Edit the permitted fields and choose relevant tags.','Save and reopen the record to confirm the changes.'],'datasheet'),
   leaf('Choose a customer status',['Open Add customer or the existing record.','Use Hot or Warm for an active opportunity, Cold for low interest, or Frozen when work is paused.','Write the reason and next action. Use your team’s agreed definitions and save.'],'entry'),
   leaf('Add business requirements',['Open the customer record or Add customer.','Expand More customer details and enter the requirements, business type and budget if known.','Save only confirmed information.'],'entry'),
   leaf('Customer asked not to be contacted',['Open the customer record.','Record the request and use the do-not-contact control if your role permits it.','Stop outreach. Ask your supervisor to apply the restriction if you cannot edit it.'],'leads'),
   leaf('Request management verification',['Save the customer details and supporting notes.','Ask your manager to review the record in Client reviews.','Wait for approval before treating the record as verified.'],'',['ADMIN','MANAGER','TL','ASSOCIATE']),
   leaf('Review a client verification',['Open Client reviews.','Select the pending record and inspect the evidence and current version.','Approve or request corrections using the available review controls.'],'clientreviews')
  ]),
  branch('Conversation or recording',[
   leaf('Document a conversation',['Open Add customer or the existing customer record.','Enter the actual outcome and notes. Include requirements, classification and next action where applicable.','Save the record. Do not mark a connection that did not happen.'],'entry'),
   leaf('Attach an authorized recording',['Open Add customer and expand Conversation or recording.','Select the audio file and confirm documented permission from all participants.','Save and verify the attachment on the record. If consent is missing, do not upload.'],'entry'),
   leaf('Review a saved recording',['Open Conversation history and select the relevant record.','Play the recording only if you have access.','Record quality feedback through the audit controls if authorized.'],'calls'),
   leaf('Log an unsuccessful contact',['Open Add customer or the existing conversation workflow.','Record the actual outcome such as no answer or busy and add a short reason.','Schedule another attempt only when appropriate. Save the record.'],'entry'),
   leaf('An upload failed',['Check the connection and file type and size shown on the form.','Keep the original recording secure and retry only after confirming consent.','If it still fails, report the error to your administrator without sharing the audio in chat.'],'')
  ]),
  branch('Follow-up or reminder',[
   leaf('Schedule a follow-up',['Open the customer record.','Enter the agreed follow-up date and time and add a note about the next action.','Save and check the record.'],'leads'),
   leaf('Review due follow-ups',['Open Follow-ups.','Review the due time and customer details.','Open the record, document the outcome and reschedule only if needed.'],'reminders'),
   leaf('A reminder is incorrect',['Open the related customer record.','Correct or remove the follow-up based on the latest agreement.','Save and refresh the follow-up inbox.'],'leads')
  ]),
  branch('Daily work or performance',[
   leaf('Check today’s target',['Open Daily activity.','Review the server-recorded target and documented activity.','Complete any missing records before submitting the day.'],'workday'),
   leaf('Submit the day',['Open Daily activity.','Review the totals and resolve open work.','Add the required notes and submit when the day is complete.'],'workday'),
   leaf('Review productivity',['Open Productivity.','Choose the report date and review activity and target totals.','Raise discrepancies with your supervisor using the underlying records.'],'productivity'),
   leaf('Review team performance',['Open Command centre.','Check team totals and pending items for the selected period.','Open the relevant employee or activity view to investigate.'],'command'),
   leaf('Review an incentive',['Open Productivity and select the relevant day.','Review any approved incentive and its recorded reason.','Ask a manager to investigate discrepancies before treating it as payable.'],'productivity'),
   leaf('Review reports or targets',['Open Performance reports.','Select the reporting period.','Review or export the permitted report. Use the target controls only if authorized.'],'reports')
  ]),
  branch('Team or lead assignment',[
   leaf('Send a team notice',['Open My team.','Write the notice in the team message box. Managers and TLs can select Notice.','Send and check the team message history.'],'teamspace'),
   leaf('Read a quality score',['Open Quality scores or My score.','Choose the date and, if authorized, the associate.','Review target progress and QA feedback. Raise a correction with the reviewer if evidence is missing.'],'scores'),
   leaf('Request a score correction',['Open Quality scores and choose the associate and day.','Enter the proposed quality score and evidence.','Submit for independent manager approval. The original audits remain available.'],'scores',['ADMIN','MANAGER','TL','AUDITOR']),

   leaf('Assign leads',['Open Lead allocation.','Select eligible leads and active associates in your permitted team.','Review the selection before submitting and verify the resulting assignments.'],'allocation'),
   leaf('Manage an employee account',['Open Team & users.','Enter the employee’s verified details, role and team.','Send the invitation through the available controls and check its status in Email operations.'],'team'),
   leaf('Research a new prospect',['Open Prospect research.','Enter the business identity, contact and supporting research.','Submit for verification. Wait for authorized clearance before outreach.'],'procurement',['ADMIN','MANAGER','TL']),
   leaf('Review a campaign',['Open Campaigns.','Check the team, approved script and campaign state.','Ask the campaign owner to correct any missing assignment or paused campaign.'],'campaigns'),
   leaf('Review team activity',['Open My team.','Review the activity visible to your role.','Contact the responsible supervisor about missing or incorrect assignments.'],'teamspace'),
   leaf('Manage workday exceptions',['Open Workday management.','Select the employee and date.','Document the reason and save only with the required approval.'],'workrules'),
   leaf('Manage available tags',['Open Tag catalogue.','Review existing tags to avoid duplicates.','Add or update an approved tag, then verify it is available in customer entry.'],'tagcatalog')
  ]),
  branch('Quality or coaching',[
   leaf('Audit a conversation',['Open Audit queue.','Review the conversation and authorized evidence.','Complete the scorecard with specific feedback and submit if permitted.'],'audits'),
   leaf('Assign an independent review',['Open Review assignments.','Choose an eligible completed conversation and an authorized auditor.','Save the assignment and confirm it appears in the list.'],'auditassign',['ADMIN','MANAGER','TL']),
   leaf('Correct a quality concern',['Open Coaching and read the reviewer’s feedback.','Document the corrective action and acknowledge it when requested.','Ask the assigned reviewer to confirm closure.'],'coaching'),
   leaf('Review coaching feedback',['Open Coaching.','Read the evidence and requested corrective actions.','Acknowledge or record an action plan when the controls allow it.'],'coaching'),
   leaf('Monitor the live floor',['Open Live floor.','Review the current team activity within your scope.','Open the relevant record before taking action.'],'floor')
  ]),
  branch('Sales, payments or commission',[
   leaf('Review a pending sale',['Open Revenue & handover.','Check the approved sale details and supporting reference.','Ask an authorized manager to resolve discrepancies before recording payment.'],'revenue'),
   leaf('Record a verified receipt',['Open Revenue & handover.','Select the approved sale and verify the amount and reference against payment evidence.','Record the receipt if authorized and check the remaining balance.'],'revenue',['ADMIN','MANAGER']),
   leaf('Complete customer handover',['Open Revenue & handover.','Check the requirements and receipt status.','Update the handover only when the receiving team and approval are confirmed.'],'revenue',['ADMIN','MANAGER']),
   leaf('Review commission or payout',['Open Commissions.','Review the approved sale and commission ledger.','Record a payout only after external payment is confirmed and you have permission.'],'commissions')
  ]),
  branch('Account, alerts or integrations',[
   leaf('Change my password',['Open Settings.','Enter the current password and a strong new password.','Save and sign in again when prompted.'],'settings'),
   leaf('Recover my password',['Return to the sign-in screen.','Select Forgot password and enter your registered email.','Use the recovery link if it arrives. Contact your administrator if the address needs updating.'],''),
   leaf('Enable notifications',['Open Settings.','Select Enable background alerts and allow browser permission if supported.','Check Notifications for in-portal alerts. Device delivery still needs verification.'],'settings'),
   leaf('Install BI Sales',['Open Settings or your browser’s install menu.','Choose Install app when available and follow the device prompt.','Sign in and verify notifications separately if needed.'],'settings'),
   leaf('Review an alert',['Open Notifications.','Read the alert and open the linked work where available.','Mark it read after reviewing.'],'notifications'),
   leaf('Investigate missing email',['Open Email operations.','Check the recipient, queue status and provider response.','Review uncertain sends with the provider before retrying to avoid duplicates.'],'email'),
   leaf('Check integration readiness',['Open Integration readiness.','Review the database and provider states.','Follow the indicated action for each unverified or failed service.'],'integrations')
  ]),
  branch('Activity and accountability',[
   leaf('Find who changed a record',['Open Activity history.','Filter by date, actor or category.','Review the action and related record reference within your permitted scope.'],'activity'),
   leaf('Review sign-ins',['Open Activity history and select Access.','Review successful and known-account failed sign-ins and sign-outs.','Report unexpected access to the administrator.'],'activity')
  ]),
  branch('Something is not working',[
   leaf('A page will not load',['Check your connection and retry the page.','Keep unsaved notes somewhere approved for confidential work.','Report the page name, time and error to your administrator.'],''),
   leaf('I cannot see an action',['Check your signed-in role and team in My profile.','Ask your supervisor whether the action is authorized.','Do not share accounts or attempt to bypass access controls.'],'profile'),
   leaf('Records look out of date',['Refresh the relevant list and check the sync status.','Confirm the record was saved and that you are in the correct team.','Report persistent differences with the record reference to your supervisor.'],'datasheet'),
   leaf('I forgot my username',['Ask your administrator to confirm your registered account.','Use the registered email for password recovery if needed.','Never send your password in a message.'],'')
  ])
 ]);
}
function visibleDecisionTree(node,allowed,role){
 if(node.choices){
  const choices=node.choices.map(n=>visibleDecisionTree(n,allowed,role)).filter(Boolean);
  return choices.length?{...node,choices}:null;
 }
 if(node.roles&&!node.roles.includes(role))return null;
 if(node.target&&!allowed.has(node.target))return null;
 return node;
}
function openDecisionTree(opener,contextPage=''){
 if(document.querySelector('#bi-decision-dialog'))return;
 const allowed=new Set(me?workspaceItems().map(([key])=>key):[]);
 const root=me?visibleDecisionTree(decisionTree(),allowed,me.role):{
  title:'Sign-in help',choices:[
   {title:'Sign in',steps:['Enter the username and password provided by your administrator.','Use Forgot password if you need a recovery link.'],target:''},
   {title:'Account access problem',steps:['Confirm you are using the correct portal address.','Ask your administrator to check your account and registered email.','Keep passwords and recovery links private.'],target:''}
  ]
 };
 const dialog=document.createElement('dialog');dialog.id='bi-decision-dialog';dialog.className='learning-dialog decision-dialog';
 dialog.setAttribute('aria-labelledby','bi-decision-title');
 const local= contextPage&&root.choices ? procedureLeaves(root).filter(n=>n.target===contextPage):[];
 const trail=local.length?[root,{title:'Procedures for this section',choices:local}]:[root];
 function draw(){
  const node=trail[trail.length-1];
  dialog.innerHTML=`<div class="learning-dialog-head"><h2 id="bi-decision-title">Decision tree</h2><button type="button" data-decision="close" aria-label="Close decision tree">×</button></div>
   <p class="muted">${E(trail.slice(0,-1).map(n=>n.title).join(' › ')||'Choose a situation to see what to do.')}</p>
   <h3 tabindex="-1">${E(node.title)}</h3>
   ${node.choices?`<div class="decision-choices">${node.choices.map((n,i)=>`<button type="button" data-decision="choice" data-choice="${i}">${E(n.title)} <span aria-hidden="true">›</span></button>`).join('')}</div>`
    :`<div class="procedure-meta"><p><b>Who</b> · ${E(procedureInfo(node,me?.role).who)}</p><p><b>When</b> · ${E(procedureInfo(node,me?.role).when)}</p><p><b>Purpose</b> · ${E(procedureInfo(node,me?.role).why)}</p></div><ol class="decision-steps">${node.steps.map(s=>`<li>${E(s)}</li>`).join('')}</ol><p class="muted"><b>Next</b> · ${E(procedureInfo(node,me?.role).next)}</p>${procedureInfo(node,me?.role).links.filter(k=>allowed.has(k)).map(k=>`<button type="button" data-decision="link" data-target="${E(k)}">${E(workspaceItems().find(([key])=>key===k)?.[1]||k)}</button>`).join('')}`}
   <div class="learning-dialog-actions">
    ${!node.choices&&node.target&&allowed.has(node.target)?'<button type="button" class="primary" data-decision="open">Open section</button>':''}
    ${trail.length>1?'<button type="button" data-decision="back">Back</button><button type="button" data-decision="restart">Start over</button>':''}
   </div>`;
 }
 dialog.addEventListener('click',async e=>{
  const btn=e.target.closest('[data-decision]');if(!btn)return;
  const action=btn.dataset.decision,node=trail[trail.length-1];
  if(action==='close'){dialog.close();return}
  if(action==='open'||action==='link'){
   const destination=action==='link'?btn.dataset.target:node.target;
   if(!me||!allowed.has(destination))return;
   if(entryDirty&&!await confirmEntryLeave())return;
   dialog.close();await go(destination);return;
  }
  if(action==='choice'&&node.choices?.[Number(btn.dataset.choice)])trail.push(node.choices[Number(btn.dataset.choice)]);
  if(action==='back'&&trail.length>1)trail.pop();
  if(action==='restart')trail.splice(1);
  draw();dialog.querySelector('h3')?.focus();
 });
 dialog.addEventListener('close',()=>{dialog.remove();if(!document.querySelector('#bi-decision-dialog')&&opener?.isConnected)opener.focus()},{once:true});
 draw();document.body.append(dialog);dialog.showModal();
}

// Activity views use server-enforced scope. Page visits are client-reported;
// business changes and sign-ins are recorded by the server.
let lastTrackedPage='',activityFilters={},activityCursor=null,activityBusy=false,activityRequest=0,activityExpanded=false;
function resetActivityState(){lastTrackedPage='';activityFilters={};activityCursor=null;activityExpanded=false;activityRequest++;activityBusy=false}
function trackWorkspacePage(){
 if(!me)return;
 const key=({'lead-detail':'leads','call-detail':'calls','productivity-detail':'productivity','user-profile':'team',tools:'workspace'})[page]||page;
 const signature=me.id+':'+key;
 if(!key||signature===lastTrackedPage)return;
 lastTrackedPage=signature;
 api('/activity/visit','POST',{page:key}).catch(()=>{});
}
const activityLabel=s=>human(s).toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
const activityCategories=['access','customers','conversations','quality','productivity','revenue','communication','administration','navigation'];
function activityRows(rows){
 return rows.map(r=>{
  const system=r.action==='INCOMPLETE_CALL_ALERT',failed=r.action==='LOGIN_FAILED';
  const actor=system?'System':failed?'Attempt against '+(r.name||'account'):r.name||'Unknown account';
  const refs=[r.lead_id?'Customer BI-'+String(r.lead_id).padStart(6,'0'):'',r.call_id?'Call '+r.call_id:'',r.subject_name?'Related: '+r.subject_name:''].filter(Boolean);
  const details=[r.details?.status,r.details?.decision,r.details?.classification,r.details?.outcome,r.details?.day,r.details?.page?'Section: '+activityLabel(r.details.page):'',Array.isArray(r.details?.fields)&&r.details.fields.length?'Fields: '+r.details.fields.join(', '):'',r.details?.campaign_id?'Campaign '+r.details.campaign_id:'',r.details?.sale_id?'Sale '+r.details.sale_id:'',r.details?.target?'Target '+r.details.target:''].filter(Boolean);
  return `<article class="activity-item"><div class="activity-heading"><div><b>${E(activityLabel(r.action))}</b><p>${E(actor)}${!system&&r.username?' · '+E(r.username):''}${!system&&r.role?' · '+E(r.role):''}</p></div><time datetime="${E(r.created_at)}">${E(fmt(r.created_at))}</time></div>
   <small>${E(r.team_name||'Team not recorded')}${r.legacy?' · Older record':''}${r.action==='WORKSPACE_PAGE_OPENED'?' · Browser-reported':''}</small>
   ${refs.length?`<p>${E(refs.join(' · '))}</p>`:''}${details.length?`<p class="muted">${E(details.join(' · '))}</p>`:''}
   <div class="actions">${r.lead_id?button('Open customer','lead:'+r.lead_id):''}${r.call_id?button('Open conversation','call:'+r.call_id):''}</div></article>`;
 }).join('')||'<div class="empty">No activity matches these filters.</div>';
}
async function activityPage(){
 page='activity';activityExpanded=false;
 const scope=me.role==='ADMIN'?'All teams': ['MANAGER','TL'].includes(me.role)&&me.team_id!=null?'Your team and your actions':me.role==='AUDITOR'?'Your actions and team quality reviews':'Your activity and assigned actions';
 layout(title('Activity history',scope+' · India Standard Time')+`<section class="card"><h2>Recent connections</h2><p class="muted">Browser signals within the last 2 minutes. This does not establish attendance.</p><div data-activity-sessions>Loading connections…</div></section><section class="card"><form data-activity-filter><div class="fields">
  <label>Actor name or username<input name="search" maxlength="80" value="${E(activityFilters.search||'')}"></label>
  <label>Date (IST)<input type="date" name="day" value="${E(activityFilters.day||'')}"></label>
  <label>Category<select name="category">${opts([{value:'',label:'All categories'},...activityCategories.map(v=>({value:v,label:activityLabel(v)}))],activityFilters.category||'')}</select></label>
  ${me.role==='ADMIN'?`<label>Team ID (optional)<input name="team" type="number" min="1" value="${E(activityFilters.team||'')}"></label>`:''}
  </div><div class="actions"><button class="primary">Apply filters</button><button type="button" data-activity-action="clear">Clear</button><button type="button" data-activity-action="refresh">Refresh</button></div></form></section>
  <section class="card"><p class="muted" data-activity-status>Loading activity…</p><div data-activity-list></div><div class="actions"><button type="button" data-activity-action="more" hidden>Load older activity</button></div></section>`);
 await Promise.all([loadActivity(),loadActivitySessions()]);
}
async function loadActivitySessions(){
 const root=app.querySelector('[data-activity-sessions]');if(!root)return;
 try{const d=await api('/activity/sessions');if(!root.isConnected)return;root.innerHTML=d.rows.map(r=>`<div class="activity-item"><b>${E(r.name)}</b> · ${E(r.role)}<p>${E(r.device)} · ${E(r.browser)} / ${E(r.os)}<br>Signed in ${E(fmt(r.started_at))} · Last signal ${E(fmt(r.last_seen_at))}<br>Approximate network location: ${E(r.location)}</p></div>`).join('')||'<p>No recent browser signals in your scope.</p>';}catch(e){if(root.isConnected)root.textContent='Connections unavailable. '+e.message}
}
async function loadActivity(more=false){
 const root=app.querySelector('[data-activity-list]');if(!root)return;
 const request=++activityRequest;activityBusy=true;activityExpanded=more||activityExpanded;const status=app.querySelector('[data-activity-status]'),buttonMore=app.querySelector('[data-activity-action="more"]');
 try{
  const params=new URLSearchParams(Object.entries(activityFilters).filter(([,v])=>v));
  if(more&&activityCursor)params.set('before',activityCursor);
  const d=await api('/activity?'+params);
  if(!root.isConnected||request!==activityRequest)return;
  if(more)root.insertAdjacentHTML('beforeend',activityRows(d.rows));else root.innerHTML=activityRows(d.rows);
  activityCursor=d.next;buttonMore.hidden=!d.next;status.textContent=d.scope+' · Updated '+clockText();
 }catch(e){if(root.isConnected)status.textContent='Activity could not be loaded. '+e.message}
 finally{if(request===activityRequest)activityBusy=false}
}
setInterval(()=>{if(me&&page==='activity'&&!document.hidden&&!activityBusy&&!activityExpanded&&!app.querySelector('form:focus-within')){loadActivity();loadActivitySessions()}},30000);
app.addEventListener('submit',e=>{
 const form=e.target.closest('[data-activity-filter]');if(!form)return;
 e.preventDefault();activityFilters=Object.fromEntries(new FormData(form));activityCursor=null;activityExpanded=false;loadActivity();
});
app.addEventListener('click',e=>{
 const action=e.target.closest('[data-activity-action]')?.dataset.activityAction;if(!action)return;
 if(action==='clear'){activityFilters={};activityCursor=null;activityExpanded=false;activityPage();return}
 if(action==='refresh'){activityCursor=null;activityExpanded=false;loadActivity();loadActivitySessions();return}
 if(action==='more'&&activityCursor)loadActivity(true);
});
function updateLearningUI(){
 for(const el of document.querySelectorAll('[data-learning="tutorial"]')){
  el.setAttribute('aria-pressed',String(tutorialEnabled));
  const state=el.querySelector('span');if(state)state.textContent=tutorialEnabled?'On':'Off';
 }
 for(const el of document.querySelectorAll('[data-learning-tip]'))el.hidden=!tutorialEnabled;
}
function openOnboarding(opener){
 if(document.querySelector('#bi-onboarding-dialog'))return;
 const role=me?.role||'', allowed=new Set(me?workspaceItems().map(([key])=>key):[]);
 const steps=onboardingSteps(role), dialog=document.createElement('dialog');
 dialog.id='bi-onboarding-dialog';dialog.className='learning-dialog';
 dialog.setAttribute('aria-labelledby','bi-onboarding-title');
 let index=0;
 function draw(){
  const [heading,detail,target]=steps[index];
  dialog.innerHTML=`<div class="learning-dialog-head"><h2 id="bi-onboarding-title">Guided onboarding</h2><button type="button" data-step="close" aria-label="Close onboarding">×</button></div>
   <p class="muted">Step ${index+1} of ${steps.length}</p><progress value="${index+1}" max="${steps.length}" aria-label="Onboarding progress"></progress>
   <h3>${E(heading)}</h3><p>${E(detail)}</p><div class="learning-dialog-actions">
   ${target&&allowed.has(target)?'<button type="button" data-step="open">Open this section</button>':''}
   <button type="button" data-step="decision">Decision tree</button>
   <button type="button" data-step="back" ${index===0?'disabled':''}>Back</button>
   <button type="button" class="primary" data-step="next">${index===steps.length-1?'Finish':'Next'}</button></div>`;
 }
 dialog.addEventListener('click',async e=>{
  const action=e.target.closest('[data-step]')?.dataset.step;if(!action)return;
  if(action==='close'||(action==='next'&&index===steps.length-1)){dialog.close();return}
  if(action==='decision'){dialog.close();openDecisionTree(opener);return}
  if(action==='open'){const target=steps[index][2];if(entryDirty&&!await confirmEntryLeave())return;dialog.close();if(me&&allowed.has(target))await go(target);return}
  if(action==='back'&&index>0)index--;else if(action==='next'&&index<steps.length-1)index++;
  draw();dialog.querySelector('[data-step="next"]')?.focus();
 });
 dialog.addEventListener('close',()=>{dialog.remove();if(opener?.isConnected)opener.focus()},{once:true});
 draw();document.body.append(dialog);dialog.showModal();
}
app.addEventListener('click',e=>{
 const el=e.target.closest('[data-learning]');if(!el)return;
 if(el.dataset.learning==='tutorial'){
  tutorialEnabled=!tutorialEnabled;
  try{window.localStorage.setItem('bi-tutorial-enabled',String(tutorialEnabled))}catch{}
  updateLearningUI();
 }else if(el.dataset.learning==='onboarding')openOnboarding(el);
 else if(el.dataset.learning==='decision')openDecisionTree(el,page);
});
setInterval(()=>{
 for(const el of document.querySelectorAll('[data-bi-clock]')){const date=new Date();el.textContent=clockText(date);el.dateTime=date.toISOString()}
},1000);
(async()=>{showLoading('Opening your workspace','Connecting securely to BI Sales…');try{await Promise.all([boot(),new Promise(resolve=>setTimeout(resolve,1500))]);}finally{hideLoading()}})();


window.addEventListener('resize',()=>{if(window.innerWidth>800)app.querySelector('#mobile-menu[open]')?.close()});


app.addEventListener('change',e=>{if(e.target.name==='chat_team'){teamChatId=Number(e.target.value);const chatRoot=app.querySelector('[data-team-chat-list]');if(chatRoot)chatRoot.textContent='Loading messages…';refreshTeamChat();renderWorkComposer();refreshWorkBoard()}});

let scoreAgent=null,scoreDay='';
async function scorePage(){
 page='scores';scoreDay=scoreDay||todayIST();const own=me.role==='ASSOCIATE';
 const people=own?[{id:me.id,name:me.name}]:((await api('/users')).filter(u=>u.role==='ASSOCIATE'&&u.active));
 if(!people.length){layout(title('Quality scores','No associates in your scope.')+'<section class="card empty">Assign an associate to your team first.</section>');return}
 if(!people.some(u=>u.id===scoreAgent))scoreAgent=people[0].id;
 const d=await api('/productivity/score?agent_id='+scoreAgent+'&day='+encodeURIComponent(scoreDay));
 layout(title(own?'My score':'Quality scores','Daily performance · India Standard Time')+
 `<section class="card"><form data-form="scorefilter" class="goal-form">${own?'':select('agent_id','Associate',people.map(u=>({value:u.id,label:u.name})),scoreAgent,true)}${field('day','Date',scoreDay,'date',true)}<button>View score</button></form></section>
 <div class="metrics">${[['Daily score',d.score==null?'Pending':d.score+'/100'],['Connected / target',d.connected+'/'+(d.target??'—')],['QA quality',d.quality==null?'Not audited':d.quality+'/100']].map(([k,v])=>`<div class="metric"><small>${E(k)}</small><strong>${E(v)}</strong></div>`).join('')}</div>
 <section class="card"><h2>How your score is calculated</h2><p>70% distinct connected customers against the daily target, capped at 100%. 30% average of the latest QA audit per completed call. A score is pending until both are available.</p><p>${E(d.attempts)} completed attempts · ${E(d.audited)} audited calls · ${d.open?'Open call needs completion':'No open call'} · ${d.submitted?'Daily report submitted':'Daily report pending'}</p><p class="muted">${d.excused?'Approved day exception. ':''}${E(d.short_calls)} connected calls under 30 seconds. Short calls are review signals only. Missing days without a recorded target are unscored. Suspected invalid leads require evidence and human review.</p></section>
 ${!own?`<section class="card"><h2>Propose QA correction</h2><form data-form="scoreproposal:${scoreAgent}" class="formgrid">${field('quality','Proposed quality score (0–100)',d.quality??'','number',true)}${textArea('reason','Evidence and reason for correction', '',true)}<button class="primary">Submit for manager approval</button></form></section>`:''}
 <section class="card"><h2>Correction history</h2>${d.reviews.map(r=>`<div class="entry">${pill(r.status)} ${own?'Approved correction':E(r.quality+'/100 · '+r.reason)}<p>${E(r.decision_note||'')}</p>${isHigh()&&r.status==='PENDING'&&r.requested_by!==me.id?`<form data-form="scoredecision:${r.id}">${textArea('note','Decision reason','',true)}<div class="actions"><button name="decision" value="APPROVE">Approve</button><button name="decision" value="REJECT">Reject</button></div></form>`:''}</div>`).join('')||'<p>No corrections recorded.</p>'}</section>`);
}

async function profilePreferencePanel(){
 const root=app.querySelector('[data-profile-preference]');if(!root)return;
 try{const d=await api('/profile-preferences');if(!root.isConnected)return;
 root.innerHTML=`<section><h3>Preferred display name</h3><p class="muted">Optional nickname for your profile. Your employee ID and verified account identity stay unchanged.</p><form data-form="profilepref" class="goal-form">${field('preferred_name','Preferred name',d.preferred_name)}<button>Save name</button></form></section>`;
 }catch{if(root.isConnected)root.textContent='Preferred name settings are temporarily unavailable.'}
}

// Procedures are written for the role currently signed in. Links are filtered
// through the same navigation permissions as the decision tree.
function procedureLeaves(node){return node.choices?node.choices.flatMap(procedureLeaves):[node]}
function procedureInfo(node,role){
 const who={ASSOCIATE:'Sales associate',AUDITOR:'QA reviewer',TL:'Team leader',MANAGER:'Manager',ADMIN:'Administrator'}[role]||'Authorized user';
 const info={
  entry:['When a customer is first added','Capture accurate customer details',['datasheet','leads']],
  datasheet:['When editing a saved customer','Keep the customer record and tags current',['entry','leads']],
  leads:['When searching or updating a customer','Avoid duplicate records and respect contact restrictions',['datasheet','reminders']],
  calls:['After a conversation or recording upload','Preserve evidence and the actual outcome',['coaching','audits']],
  reminders:['When a callback is due','Follow the agreed next action',['leads','workday']],
  workday:['During work and at day end','Document customer activity and daily progress',['productivity','datasheet']],
  productivity:['At daily or monthly review','Compare documented activity with targets',['scores','workday']],
  scores:['After QA review or when a score is disputed','Review transparent performance and corrections',['coaching','productivity']],
  teamspace:['When sharing team updates','Keep team notices and assignments visible',['allocation','command']],
  allocation:['When leads need distribution','Assign eligible records to authorized associates',['teamspace','leads']],
  audits:['After a completed conversation','Review evidence consistently',['auditassign','scores','coaching']],
  coaching:['When feedback is assigned','Document corrective actions and closure',['scores','audits']],
  revenue:['After a sale is submitted for approval','Verify value, receipts and handover',['commissions','leads']],
  commissions:['After a sale or confirmed payout','Reconcile approved commission and recorded payments',['revenue']],
  settings:['When account preferences need updating','Maintain account security',['profile','notifications']],
  activity:['When investigating a change','Review authorized accountability records',['teamspace','clientreviews']]
 }[node.target]||['When this situation applies','Follow the documented process',['profile']];
 return {who:who+' · within assigned permissions',when:info[0],why:info[1],next:'Verify the saved result. Escalate missing access or discrepancies to your supervisor.',links:info[2]};
}

// Keep scheduling visible and require a date for actionable classifications.
app.addEventListener('change',e=>{
 const el=e.target;
 if(el.name!=='classification')return;
 const form=el.closest('form[data-form^="leadtags:"],form[data-form="customerentry"]');
 if(!form)return;
 const date=form.elements.follow_up_ist;
 if(date)date.required=['HOT','WARM','NEGOTIATION'].includes(el.value)||(form.dataset.form.startsWith('leadtags:')&&el.value!=='LOST');
});

app.addEventListener('change',e=>{
 const f=e.target.closest('form[data-form="newinvite"],form[data-form="newuser"]');
 if(!f||!['role','team_id'].includes(e.target.name))return;
 const root=f.querySelector('[data-reporting-fields]');if(root)root.innerHTML=reportingFields(f.elements.team_id.value,f.elements.role.value);
});

document.addEventListener('pointerdown',()=>{if(soundEnabled)unlockTone()},{passive:true});
document.addEventListener('keydown',()=>{if(soundEnabled)unlockTone()});

let workMembers=[],workBusy=false,workSignature="";
function renderWorkComposer(){
 const root=app.querySelector('[data-work-compose]');if(!root)return;
 if(!['ADMIN','MANAGER','TL'].includes(me.role)||!teamChatId){root.innerHTML='';return}
 const people=workMembers.filter(u=>u.active&&Number(u.team_id)===Number(teamChatId));
 root.innerHTML=`<form data-form="workpost"><div class="fields">
 ${select('audience','Audience',[{value:'TEAM',label:'Whole team'},{value:'PERSONAL',label:'Personal assignment'},{value:'SUPERVISORS',label:'Managers and team leaders'}],'TEAM')}
 ${select('recipient_id','Recipient',[{value:'',label:'Select for personal assignment'},...people.map(u=>({value:u.id,label:u.name+' · '+employeeCode(u.id)}))],'')}
 ${textArea('body','Message or instructions','',true)}${field('tags','Tags, comma separated')}${field('due_ist','Due date / time (IST)','','datetime-local')}
 <label class="wide">Attachment · up to 2 MB<input name="attachment" type="file" accept=".xlsx,.csv,.pdf,.docx,.doc,.txt,.tsv"></label>
 </div><div class="actions"><button class="primary">Post assignment</button></div></form>`;
}
async function refreshWorkBoard(force=false){
 const root=app.querySelector('[data-work-list]');if(!root||!teamChatId||workBusy)return;
 const team=teamChatId;workBusy=true;
 try{
  const rows=await api('/work-board?team_id='+team);if(!root.isConnected||team!==teamChatId||(!force&&root.contains(document.activeElement)))return;
  const signature=team+':'+JSON.stringify(rows);if(!force&&signature===workSignature&&root.childElementCount)return;workSignature=signature;
  const top=root.scrollTop,name=id=>workMembers.find(u=>u.id===id)?.name||employeeCode(id);
  root.innerHTML=rows.map(r=>`<article class="work-message">
   <div class="row spread"><b>${E(name(r.author_id))}</b><small>${E(fmt(r.created_at))}</small></div>
   <small>${E(r.audience==='PERSONAL'?'Personal · '+name(r.recipient_id):r.audience==='SUPERVISORS'?'Supervisors':'Team')}</small>
   <p class="work-body">${E(r.body)}</p>
   <div class="tagline">${arr(r.tags).map(t=>`<span class="tag">${E(t)}</span>`).join('')}</div>
   ${r.due_at?`<p>Due · ${E(fmt(r.due_at))}</p>`:''}
   ${r.file_name?`<details class="work-preview"><summary>Preview · ${E(r.file_name)}</summary><pre>${E(r.preview)}</pre>${button('Download attachment','workfile:'+r.id)}</details>`:''}
   ${r.replies.map(x=>`<div class="work-reply"><b>${E(name(x.user_id))}</b> <small>${E(fmt(x.created_at))}</small><p>${E(x.body)}</p></div>`).join('')}
   ${me.role!=='AUDITOR'?`<form data-form="workreply:${r.id}" class="work-reply-form"><label>Reply<input name="body" required maxlength="2000"></label><button>Send</button></form>`:''}
   <div class="actions">${r.done?'<small>Completed</small>':me.role!=='AUDITOR'?button('Mark complete','workcomplete:'+r.id):''}</div></article>`).join('')||'<p class="muted">No assignments yet.</p>';
  root.scrollTop=top;
 }catch{if(root.isConnected)root.textContent='Assignments currently unavailable. Retry shortly.'}finally{workBusy=false}
}
setInterval(()=>{if(!document.hidden)refreshWorkBoard()},15000);
