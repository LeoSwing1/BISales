// Contact actions, number validation, tag reach and record attribution.
//
// Each of these came from using the deployed app rather than from reading it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderTemplate, appSource} from './browser-context.mjs';

const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
const lead = (extra = {}) => ({id: 7, business: 'Dev Traders', phone: '+919506698705', ...extra});

test('a customer number can be acted on, not just read', () => {
 // Every number was inert text, so an associate read it off the screen and
 // retyped it into their phone.
 const html = renderTemplate(`contactActions(${JSON.stringify(lead())})`);
 assert.match(html, /href="tel:\+919506698705"/, 'must offer the phone dialler');
 assert.match(html, /href="https:\/\/wa\.me\/919506698705"/, 'wa.me takes digits with no plus');
 assert.match(html, /data-action="copynumber:\+919506698705"/);
 assert.match(html, /rel="noopener noreferrer"/, 'external link must not leak the opener');
});

test('the portal still never places the call itself', () => {
 // The requirement is that employees are not made to dial inside the app.
 // tel: and wa.me hand off to the device; neither is an in-app call.
 assert.doesNotMatch(appSource, /deskComposer|data-form="deskstart"|data-dial/, 'in-app dialling must not return');
});

test('a customer marked do-not-call offers no way to contact them', () => {
 const blocked = renderTemplate(`contactActions(${JSON.stringify(lead({dnc: 1}))})`);
 assert.doesNotMatch(blocked, /href="tel:|wa\.me|copynumber/, 'a blocked contact must expose no channel');
 assert.match(blocked, /Contact blocked/);
});

test('an unusable number produces no controls at all', () => {
 for (const phone of ['', null, undefined, 'dev traders', '12345']) {
  assert.equal(renderTemplate(`contactActions(${JSON.stringify(lead({phone}))})`), '',
   JSON.stringify(phone) + ' must not produce a dial control');
 }
});

test('a number field accepts digits while it is being typed', () => {
 // type="tel" only changes the keyboard; a name could be typed in and was
 // rejected by the server only after pressing Save.
 const html = renderTemplate("field('phone','Customer number','','tel',true,true)");
 const pattern = html.match(/pattern="([^"]*)"/);
 assert.ok(pattern, 'number field must carry a pattern');
 const re = new RegExp('^' + pattern[1] + '$');
 assert.ok(re.test('9506698705'), 'a 10-digit Indian number is valid');
 assert.ok(re.test('+919506698705'), 'E.164 is valid');
 assert.ok(!re.test('dev traders'), 'a name must not validate');
 assert.ok(!re.test('abc123'), 'letters must not validate');
 assert.match(html, /maxlength="16"/);
 // And the typing guard strips anything that is not a digit, including pastes.
 assert.match(appSource, /input\[type=tel\]/);
 assert.match(appSource, /\(plus\?'\+':''\)\+before\.replace\(\/\\D\/g,''\)/);
 // The server stays the backstop.
 assert.match(server, /Enter a valid phone number/);
});

test('the tag catalogue reaches every screen that shows tags', () => {
 // It was fetched on two pages only, so opening a customer from the directory
 // showed a comma-separated text box and nothing else.
 assert.match(appSource, /async function ensureTags\(\)/);
 assert.match(appSource, /async function lead\(id\)\{[^\n]*ensureTags\(\)/, 'the customer record must load the catalogue');
 assert.match(appSource, /function leadFields\([^)]*\)\{[\s\S]{0,900}quickTagFields\(/, 'the record form must offer quick tags');
 assert.match(appSource, /tagsLoaded=false;await ensureTags\(\)/, 'saving the catalogue must refresh the open session');
});

test('a supervisor can see who saved each record', () => {
 const sheet = appSource.slice(appSource.indexOf('async function dataSheet'));
 assert.match(sheet, /customerRecords\(data.rows,\{showOwner:!mine\}\)/, 'supervisors must see record ownership');
 assert.match(sheet, /mine\?\[\]:\['Associate'\]/, 'the conversations list must name the associate');
 assert.match(appSource, /l.owner_name\|\|'Unassigned'/);
});

test('a missing migration explains itself instead of returning a bare error', () => {
 // Productivity reads four tables created by the v0.7 migration. The
 // serverless function never migrates, so a database that was not migrated by
 // hand returned "Internal server error" for a whole page.
 assert.match(server, /e\.code==='42P01'\|\|e\.code==='42703'\|\|\/no such table\|no such column\/i/);
 assert.match(server, /npm run db:migrate/, 'the message must name the command that fixes it');
 assert.match(server, /Existing records are not affected/, 'and must say data is safe');
});
