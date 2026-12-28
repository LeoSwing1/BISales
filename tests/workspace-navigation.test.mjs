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
for(const role of ['ASSOCIATE','TL','MANAGER','AUDITOR','ADMIN']){
 test(role+' has a complete, nonduplicated section hierarchy on desktop and mobile',()=>{
  const {run}=createNavigation(role);
  const items=Array.from(run('workspaceItems()'),([key])=>key);
  const tree=run('navigationTree(workspaceItems())');
  const grouped=Array.from(tree,g=>Array.from(g.items,([key])=>key)).flat();
  assert.deepEqual([...grouped].sort(),[...items].sort());
  assert.equal(new Set(grouped).size,grouped.length);
  const desktop=links(run('workspaceNav(workspaceItems())'));
  const menu=run('mobileWorkspaceMenu(workspaceItems())');
  assert.deepEqual(desktop,grouped);
  assert.deepEqual(links(menu),grouped);
  assert.match(menu,/<dialog class="workspace-menu"/);
  const mobile=run('mobileNav(workspaceItems(),me.role)');
  assert.ok(links(mobile).every(k=>items.includes(k)));
  assert.match(mobile,/data-action="opennav"/);
  assert.ok(tree.length<=8);
  if(role==='ASSOCIATE'){
   assert.ok(items.includes('workspace')&&!items.includes('entry'));
   assert.ok(!items.includes('clientreviews')&&!items.includes('team')&&!items.includes('allocation'));
   assert.equal(run("navigationGroupFor('workspace').label"),'Customers');
  }
  if(role==='AUDITOR')assert.ok(!items.includes('entry'));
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
});
test('customer entry retains tags, recording consent and server save',()=>{
 assert.match(source,/data-form="customerentry"/);
 assert.match(source,/Quick tags · optional/);
 assert.match(source,/name="recording"/);
 assert.match(source,/record_consent/);
 assert.match(source,/api\('\/customer-entries','POST'/);
});
