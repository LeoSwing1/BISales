import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('saved customer entries and target reviews invalidate authorized realtime sessions',()=>{
 const sql=read('scripts/realtime.sql');
 const allowlist=sql.match(/IF NEW.action NOT IN \(([^\n]+)/)?.[1]||'';
 for(const action of ['CUSTOMER_ENTRY_SAVED','TARGET_REVIEWED','TARGET_ESCALATED'])assert.ok(allowlist.includes("'"+action+"'"));
 assert.match(sql,/NEW.action IN \('TARGET_REVIEWED','TARGET_ESCALATED'\)/);
 assert.match(sql,/realtime.send\('\{\}'::jsonb/);
});
test('mobile import review and tag controls have bounded layouts and visible targets',()=>{
 const css=read('public/style.css'),js=read('public/app.js');
 assert.match(css,/form\[data-import-confirm\] \.tablewrap\{max-height/);
 assert.match(css,/\.tag-options button\{min-height:44px/);
 assert.match(js,/\['lead-detail','lead-tags'\]/);
});
