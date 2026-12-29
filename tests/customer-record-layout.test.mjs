import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderTemplate,appSource} from './browser-context.mjs';

const fixture={id:12,business:'<Acme & Sons>',phone:'+911234567890',status:'WARM',tags:'["Retail"]',owner_name:'Alex'};
test('customer records expose safe, explicit actions and ownership',()=>{
 const html=renderTemplate('customerRecords([fixture])',{extra:{fixture}});
 assert.match(html,/&lt;Acme &amp; Sons&gt;/);
 assert.match(html,/data-action="lead:12"/);
 assert.match(html,/data-action="entrylead:12"/);
 assert.match(html,/Owner · Alex/);
 assert.match(html,/WARM/);
 assert.match(html,/Retail/);
});
test('read-only auditors cannot add notes and personal lists omit ownership',()=>{
 const html=renderTemplate('customerRecords([fixture],{showOwner:false})',{role:'AUDITOR',extra:{fixture}});
 assert.doesNotMatch(html,/entrylead:|Owner ·/);
 assert.match(html,/Open record/);
});
test('directory and data sheet use the responsive record view',()=>{
 assert.match(appSource,/customerRecords\(d.rows\)/);
 assert.match(appSource,/customerRecords\(data.rows,\{showOwner:!mine\}\)/);
 assert.match(appSource,/root.contains\(document.activeElement\)/);
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 assert.match(css,/\.customer-record\{grid-template-columns:minmax\(0,1fr\)/);
 assert.match(css,/\.customer-record-actions button\{min-height:44px/);
});
test('tagging is reachable for writers and hidden from auditors',()=>{
 const writer=renderTemplate('customerRecords([fixture])',{extra:{fixture}});
 const auditor=renderTemplate('customerRecords([fixture])',{role:'AUDITOR',extra:{fixture}});
 assert.match(writer,/data-action="taglead:12"/);
 assert.doesNotMatch(auditor,/taglead:/);
 assert.match(appSource,/data-form="leadtags:/);
 assert.match(appSource,/\/classification','POST',b/);
});
test('customer directory has a bounded accessible scroll region and preserves position on refresh',()=>{
 const html=renderTemplate('customerRecords([fixture])',{extra:{fixture}});
 assert.match(html,/role="region" aria-label="Customer records, scroll to view more" tabindex="0"/);
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 assert.match(css,/\.customer-records\{max-height:min\(60vh,640px\).*overflow-y:auto/);
 assert.match(css,/max-height:55dvh/);
 assert.match(appSource,/list.scrollTop=top/);
});
test('contact status and sale request are visible on customer records',()=>{
 const html=renderTemplate('contactSaleTags(fixture)',{extra:{fixture}});
 assert.match(html,/Contact status & sale/);
 for(const value of ['COLD','WARM','HOT','FROZEN','NEGOTIATION','LOST','SALE_PENDING'])assert.ok(html.includes('value="'+value+'"'));
 assert.match(html,/data-form="contactstatus:12"/);
 const pending=renderTemplate('contactSaleTags({...fixture,status:"SALE_PENDING"})',{role:'MANAGER',extra:{fixture}});
 assert.match(pending,/Review &amp; approve sale/);
 assert.doesNotMatch(pending,/data-form="contactstatus:/);
});
