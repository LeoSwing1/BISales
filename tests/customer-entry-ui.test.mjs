// Replaces tests/sales-desk-ui.test.mjs.
//
// That suite asserted an in-app call-initiation composer (deskComposer / data-form="deskstart").
// Those functions no longer exist: associates now record a customer and attach an authorized
// mobile recording instead of placing calls from the portal. The old suite could not have caught
// the removal, because it failed earlier on a missing `window` global and never evaluated.
// These assertions cover the flow that actually ships.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderTemplate, appSource} from './browser-context.mjs';

const render = (expression, role = 'ASSOCIATE') => renderTemplate(expression, {role, id: 1});
const data = {agents: [{connected: 1, target: 30, attempts: 2, connected_calls: 1, classifications: {FROZEN: 1}, name: 'Associate'}], stages: {FROZEN: 1}, active: [], recent: []};

test('quick customer entry requires only number, name and notes', () => {
 const html = render('quickEntry()');
 assert.match(html, /data-form="customerentry"/);
 for (const required of ['phone', 'business']) {
  assert.match(html, new RegExp('name="' + required + '"[^>]*required'), required + ' must be required');
 }
 assert.match(html, /name="remarks"[^>]*required/, 'notes must be required');
});

test('every optional customer field stays available without blocking the save', () => {
 const html = render('quickEntry()');
 for (const optional of ['contact', 'email', 'city', 'industry', 'website', 'budget', 'requirement', 'classification', 'tags', 'follow_up_ist', 'recording', 'record_consent']) {
  assert.match(html, new RegExp('name="' + optional + '"'), optional + ' missing');
 }
 // Optional fields must not carry `required`, or a "simple" entry stops being simple.
 for (const optional of ['contact', 'email', 'city', 'industry', 'website', 'budget']) {
  assert.doesNotMatch(html, new RegExp('name="' + optional + '"[^>]*required'), optional + ' must not be required');
 }
});

test('recording capture documents permission and never initiates a call', () => {
 const html = render('quickEntry()');
 assert.match(html, /name="recording"[^>]*type="file"|type="file"[^>]*name="recording"/);
 assert.match(html, /recording permission is documented/);
 assert.match(html, /name="conversation"/);
 // The portal does not dial. Associates upload an authorized recording from their own phone.
 assert.doesNotMatch(appSource, /deskComposer|data-form="deskstart"/, 'in-app call initiation must not return');
});

test('conversation entry reuses the same contract and offers recording mode', () => {
 const conversation = render("entryComposer({},'conversation')");
 assert.match(conversation, /data-form="customerentry"/);
 assert.match(conversation, /name="record_consent"/);
 assert.match(conversation, /data-action="entrylookup"/, 'duplicate lookup must stay reachable');
 const recording = render("entryComposer({},'recording')");
 assert.match(recording, /name="recording"[^>]*required|required[^>]*name="recording"/, 'recording mode must require a file');
});

test('daily target panel still reports distinct connected customers', () => {
 assert.match(renderTemplate('deskStats(data)', {role: 'ASSOCIATE', id: 1, extra: {data}}), /1 \/ 30 connected/);
 assert.match(renderTemplate('deskStagePanel(data)', {role: 'ASSOCIATE', id: 1, extra: {data}}), /data-action="deskstage:FROZEN"/);
});

test('one quick-tag catalogue serves every entry screen', () => {
 // These lists were hardcoded separately in customer entry, conversation entry and
 // call disposition, and had drifted: the same associate saw CRM on one screen and
 // not on another. They now come from one place.
 const service = JSON.parse(renderTemplate('JSON.stringify(SERVICE_TAGS)', {role: 'ASSOCIATE'}));
 const status = JSON.parse(renderTemplate('JSON.stringify(STATUS_TAGS)', {role: 'ASSOCIATE'}));
 assert.deepEqual(service, ['Website', 'E-commerce', 'App', 'CRM', 'ERP', 'POS', 'WhatsApp']);
 assert.deepEqual(status, ['Hot', 'Warm', 'Cold', 'Frozen', 'Follow-up', 'Negotiation', 'Sale Pending']);
 assert.equal(new Set([...service, ...status]).size, service.length + status.length, 'no duplicated tags');
 // Only one definition of each list may exist in the source.
 for (const name of ['SERVICE_TAGS', 'STATUS_TAGS', 'CALL_TAGS']) {
  assert.equal((appSource.match(new RegExp('const ' + name + '=', 'g')) || []).length, 1, name + ' defined more than once');
 }
});

test('both entry screens offer the full catalogue, grouped by question', () => {
 for (const expression of ['quickEntry()', "entryComposer({},'lead')", "entryComposer({},'conversation')"]) {
  const html = render(expression);
  for (const tag of ['Website', 'E-commerce', 'App', 'CRM', 'ERP', 'POS', 'WhatsApp', 'Hot', 'Warm', 'Cold', 'Frozen', 'Follow-up', 'Negotiation', 'Sale Pending']) {
   assert.ok(html.includes('data-action="quicktag:' + tag + '"'), tag + ' missing from ' + expression);
  }
  assert.match(html, /Service interested in/, expression + ' must label the service question');
  assert.match(html, /Customer status/, expression + ' must label the status question');
 }
});

test('an administrator tag catalogue overrides the defaults everywhere', () => {
 const html = renderTemplate("quickTagFields([],true)", {role: 'ASSOCIATE', extra: {}, });
 assert.match(html, /quicktag:Website/, 'defaults apply when no catalogue is configured');
 const configured = renderTemplate("configuredTags=['Only This'];quickTagFields([])", {role: 'ASSOCIATE'});
 assert.match(configured, /quicktag:Only This/);
 assert.doesNotMatch(configured, /quicktag:Website/, 'a configured catalogue must replace the defaults, not extend them');
});
