import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const navigation=source.slice(source.indexOf('const navIcons='),source.indexOf('function layout('));

function renderNavigation(role){
 let content='';
 const context={
  me:{role},page:'workspace',unreadCount:0,
  E:v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;'),
  canWrite:()=>role!=='AUDITOR',canAudit:()=>role!=='ASSOCIATE',
  isHigh:()=>['ADMIN','MANAGER'].includes(role),
  title:()=>'',layout:html=>{content=html}
 };
 vm.createContext(context);
 vm.runInContext(navigation,context);
 const items=vm.runInContext('workspaceItems()',context);
 const desktop=vm.runInContext('workspaceNav(workspaceItems())',context);
 const mobile=vm.runInContext('mobileNav(workspaceItems(),me.role)',context);
 vm.runInContext('toolsPage()',context);
 return {items,desktop,mobile,tools:content};
}
const links=html=>Array.from(html.matchAll(/data-action="nav:([^"]+)"/g),m=>m[1]);
for(const role of ['ASSOCIATE','TL','MANAGER','AUDITOR','ADMIN']){
 test(role+' has compact navigation and access to every permitted workspace tool',()=>{
  const {items,desktop,mobile,tools}=renderNavigation(role);
  const permitted=Array.from(items,([key])=>key);
  const desktopLinks=links(desktop),mobileLinks=links(mobile),toolLinks=links(tools);
  assert.ok(desktopLinks.length<=7);
  assert.equal(mobileLinks.length,5);
  assert.equal(new Set([...desktopLinks,...toolLinks]).size,permitted.length);
  assert.deepEqual([...new Set([...desktopLinks,...toolLinks])].sort(),[...permitted].sort());
  assert.ok(mobileLinks.every(k=>permitted.includes(k)));
  assert.equal(new Set(toolLinks).size,toolLinks.length);
  if(role==='ASSOCIATE'){
   assert.ok(desktopLinks.includes('workspace'));
   assert.ok(!permitted.includes('team')&&!permitted.includes('allocation')&&!permitted.includes('email'));
  }
  if(role==='AUDITOR')assert.ok(!permitted.includes('entry'));
 });
}
test('customer entry retains tags, recording consent and server save',()=>{
 assert.match(source,/data-form="customerentry"/);
 assert.match(source,/Quick tags · optional/);
 assert.match(source,/name="recording"/);
 assert.match(source,/record_consent/);
 assert.match(source,/api\('\/customer-entries','POST'/);
});
