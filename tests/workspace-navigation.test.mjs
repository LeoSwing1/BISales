import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const navigation=source.slice(source.indexOf('const navIcons='),source.indexOf('function layout('));

function createNavigation(role){
 const context={
  me:{role},page:'workspace',unreadCount:3,
  E:v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;'),
  human:v=>v,canWrite:()=>role!=='AUDITOR',canAudit:()=>role!=='ASSOCIATE',
  isHigh:()=>['ADMIN','MANAGER'].includes(role),title:()=>'',layout:()=>{}
 };
 vm.createContext(context);vm.runInContext(navigation,context);
 return {context,run:code=>vm.runInContext(code,context)};
}
const links=html=>Array.from(html.matchAll(/data-action="nav:([^"]+)"/g),m=>m[1]);
const treeOf=run=>Array.from(run('navigationTree(workspaceItems())'),g=>[g.label,Array.from(g.items,([key,label])=>[key,label])]);

// The required hierarchy, as a fully authorized administrator sees it. Order is part
// of the contract: sections and the items inside them are specified, not incidental.
const REQUIRED_ADMIN_TREE=[
 ['Workspace',[['workspace','Home'],['command','Command centre'],['workday','Daily activity']]],
 ['Customers',[['entry','Add customer'],['datasheet','Customer records'],['importsheet','Import sheet'],['leads','Lead directory'],['procurement','Prospect research'],['pipeline','Sales pipeline'],['reminders','Follow-ups'],['calls','Conversation history'],['campaigns','Campaigns'],['clientreviews','Client reviews'],['handoffs','Lead handoffs']]],
 ['Team',[['teamspace','My team'],['team','Team & users'],['allocation','Lead allocation'],['workrules','Workday management']]],
 ['Quality',[['audits','Audit queue'],['auditassign','Review assignments'],['coaching','Coaching'],['scores','Quality scores'],['floor','Live floor']]],
 ['Revenue',[['revenue','Revenue & handover'],['commissions','Commissions']]],
 ['Reports',[['activity','Activity history'],['productivity','Team productivity'],['reports','Performance reports']]],
 ['Account',[['profile','My profile'],['notifications','Notifications'],['loginactivity','Sign-in activity'],['settings','Settings']]],
 ['Administration',[['email','Email operations'],['tagcatalog','Tag catalogue'],['integrations','Integration readiness']]]
];

test('an administrator sees exactly the required section hierarchy, in order',()=>{
 assert.deepEqual(treeOf(createNavigation('ADMIN').run),REQUIRED_ADMIN_TREE);
});

test('integration readiness is reachable from navigation, and only by an administrator',()=>{
 // The readiness page and its API existed but were reachable only from a button on
 // Settings, so Administration was missing a specified section.
 assert.ok(createNavigation('ADMIN').run('workspaceItems()').some(([k])=>k==='integrations'));
 for(const role of ['MANAGER','TL','AUDITOR','ASSOCIATE']){
  assert.ok(!createNavigation(role).run('workspaceItems()').some(([k])=>k==='integrations'),role+' must not reach integration readiness');
 }
});

test('every role keeps one consistent hierarchy: no item moves section by role',()=>{
 const sectionOf=new Map();
 for(const role of ['ASSOCIATE','TL','MANAGER','AUDITOR','ADMIN']){
  for(const [label,items] of treeOf(createNavigation(role).run)){
   for(const [key] of items){
    if(sectionOf.has(key))assert.equal(sectionOf.get(key),label,key+' must stay in one section across roles');
    else sectionOf.set(key,label);
   }
  }
 }
 // 'Home' in particular used to sit under Customers for associates and Workspace for everyone else.
 assert.equal(sectionOf.get('workspace'),'Workspace');
});

for(const role of ['ASSOCIATE','TL','MANAGER','AUDITOR','ADMIN']){
 test(role+' has a complete, nonduplicated section hierarchy on desktop and mobile',()=>{
  const {run}=createNavigation(role);
  const items=Array.from(run('workspaceItems()'),([key])=>key);
  const grouped=treeOf(run).flatMap(([,entries])=>entries.map(([key])=>key));
  assert.deepEqual([...grouped].sort(),[...items].sort(),'every item must belong to exactly one section');
  assert.equal(new Set(grouped).size,grouped.length,'no duplicated entries');
  assert.deepEqual(links(run('workspaceNav(workspaceItems())')),grouped,'desktop sidebar must follow the tree');
  const menu=run('mobileWorkspaceMenu(workspaceItems())');
  assert.deepEqual(links(menu),grouped,'mobile menu must be identical to desktop');
  assert.match(menu,/<dialog class="workspace-menu"/);
  const mobile=run('mobileNav(workspaceItems(),me.role)');
  assert.ok(links(mobile).every(k=>items.includes(k)),'mobile shortcuts must be authorized');
  assert.match(mobile,/data-action="opennav"/);
  assert.ok(treeOf(run).length<=8);
  // Sections are only ever a subset of the required tree, never an addition to it.
  for(const [label,entries] of treeOf(run)){
   const required=REQUIRED_ADMIN_TREE.find(([l])=>l===label);
   assert.ok(required,'unexpected section '+label);
   assert.deepEqual(entries,required[1].filter(([k])=>entries.some(([key])=>key===k)).map(([k])=>entries.find(([key])=>key===k)),label+' must keep the required order');
  }
  if(role==='ASSOCIATE'){
   assert.ok(items.includes('workspace')&&items.includes('entry'),'associates add customers');
   assert.ok(!items.includes('clientreviews')&&!items.includes('team')&&!items.includes('allocation')&&!items.includes('command'));
  }
  if(role==='AUDITOR')assert.ok(!items.includes('entry'),'auditors must not modify customers');
  if(!['ADMIN','MANAGER'].includes(role))assert.ok(!items.includes('clientreviews'));
 });
}

test('detail pages highlight their parent section and expand it',()=>{
 const {context,run}=createNavigation('ADMIN');
 context.page='lead-detail';
 assert.equal(run('currentNavKey()'),'leads');
 assert.match(run('workspaceNav(workspaceItems())'),/data-action="nav:leads" aria-current="page"/);
 assert.equal(run("navigationGroupFor(currentNavKey()).label"),'Customers');
 context.page='productivity-detail';
 assert.equal(run("navigationGroupFor(currentNavKey()).label"),'Reports');
 context.page='integrations';
 assert.equal(run("navigationGroupFor(currentNavKey()).label"),'Administration');
});

test('customer entry retains tags, recording consent and server save',()=>{
 assert.match(source,/data-form="customerentry"/);
 assert.match(source,/Quick tags · optional/);
 assert.match(source,/name="recording"/);
 assert.match(source,/record_consent/);
 assert.match(source,/api\('\/customer-entries','POST'/);
});
