import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const styles=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
const nav=[['workday','My sales desk'],['leads','Lead Studio'],['reminders','Follow-ups'],['notifications','Notifications'],['settings','Settings']];
function render(expr,fixture={}){
 const empty={addEventListener(){}};
 return runInNewContext(source.slice(0,source.lastIndexOf('(async()=>{showLoading'))+'\nme={role:"ASSOCIATE",id:1,name:"Fixture <script>"};page="workday";unreadCount=3;'+expr,{document:{querySelector:()=>empty,getElementById:()=>null,addEventListener(){}},setInterval(){},clearInterval(){},setTimeout(){},clearTimeout(){},nav,fixture});
}
test('mobile quick navigation is role-filtered, includes current-page and inbox state',()=>{
 const html=render('mobileNav(nav,"ASSOCIATE")+mobileMenu(nav)');
 assert.match(html,/aria-label="Quick navigation"/);assert.match(html,/aria-current="page"/);assert.match(html,/data-action="nav:workday"/);assert.match(html,/id="mobile-menu"/);assert.match(html,/data-action="closemenu"/);assert.match(html,/data-unread-count/);assert.doesNotMatch(html,/Fixture <script>/);assert.doesNotMatch(html,/data-action="nav:team"/);
 const auditor=render('mobileNav([["dashboard","Overview"],["audits","Audit queue"],["auditassign","Reviews"],["notifications","Inbox"]],"AUDITOR")');
 assert.match(auditor,/nav:audits/);assert.doesNotMatch(auditor,/nav:leads/);
});
test('mobile table cards retain semantic headers, escaped labels and values',()=>{
 const html=render('table(["Customer & name",""],[[E("<unsafe>"),button("Open","lead:1")]])');
 assert.match(html,/scope="col"/);assert.match(html,/data-label="Customer &amp; name"/);assert.match(html,/data-label="Actions"/);assert.match(html,/class="cell-content"/);assert.match(html,/&lt;unsafe&gt;/);assert.doesNotMatch(html,/<unsafe>/);
 assert.match(styles,/\.mobile-nav\{display:grid/);assert.match(styles,/\.desktop-sidebar,\.desktop-top-actions\{display:none\}/);assert.match(styles,/safe-area-inset-bottom/);
});
test('callback presets produce explicit IST wall times independent of the device timezone',()=>{
 assert.equal(render('followupPreset("tomorrow",Date.parse("2026-12-22T20:30:00Z"))'),'2026-12-24T10:00');
 assert.equal(render('followupPreset("hour",Date.parse("2026-12-22T20:30:00Z"))'),'2026-12-23T03:00');
 assert.equal(render('followupPreset("week",Date.parse("2026-12-22T20:30:00Z"))'),'2026-12-30T10:00');
 assert.equal(render('followupPreset("clear")'),'');
 assert.equal(render('local("2026-12-22T04:30:00Z")'),'2026-12-22T10:00');
});
test('callback agenda renders server counts and actual lead links without raw customer markup',()=>{
 const html=render('followupAgendaMarkup(fixture)',{as_of:'2026-12-22T06:00:00Z',bucket:'today',counts:{all:6,overdue:2,today:3,upcoming:1},rows:[{id:7,business:'<unsafe>',phone:'+919876543210',status:'WARM',eligible:1,owner_name:'Employee',follow_up:'2026-12-22T05:30:00Z',due:true}],total:3,offset:0});
 assert.match(html,/data-action="followupfilter:today" aria-pressed="true"/);assert.match(html,/data-action="lead:7"/);assert.match(html,/Due now/);assert.match(html,/&lt;unsafe&gt;/);assert.doesNotMatch(html,/<unsafe>/);
});

test('navigation will not discard an in-flight draft when the server rejects it',async()=>{
 const pending=render('app.querySelector=()=>({isConnected:true});draftPending=Promise.reject(new Error("Save failed"));flushDraft()');
 await assert.rejects(pending,/Save failed/);
});
