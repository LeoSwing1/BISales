// The interface direction layer, the toast stack and quick search.
//
// These cover the parts a browser check in this environment cannot reach: the
// repository's UI suites evaluate app.js in a sandbox, and navigation clicks do
// not complete under it (true on the base commit as well), so page-to-direction
// mapping is asserted as the pure function it is, plus the source contract that
// every screen goes through layout().
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {appSource, templateSource, browserContext} from './browser-context.mjs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

/** Evaluate one of app.js's own helpers in a minimal browser sandbox. */
function callHelper(expression, documentExtra = null) {
 assert.ok(templateSource().includes('function directionFor('), 'direction helpers not found in app.js');
 const context = browserContext();
 // app.js queries the document while it loads, so a host variation is merged
 // into the standard stub rather than replacing it.
 if (documentExtra) context.document = {...context.document, ...documentExtra};
 return runInNewContext(templateSource() + '\n' + expression, context);
}

test('each screen gets the direction built for its job', () => {
 const d = (page, role) => callHelper(`directionFor(${JSON.stringify(page)},${JSON.stringify(role)})`);
 // Left open on a monitor across the room.
 assert.equal(d('command', 'MANAGER'), 'floor');
 assert.equal(d('floor', 'ADMIN'), 'floor');
 assert.equal(d('command', 'TL'), 'floor');
 // Associates cannot reach the command centre, so it never overrides for them.
 assert.equal(d('command', 'ASSOCIATE'), 'signal');
 // An associate gets one direction across every screen. Scoping it per page
 // made the workspace change appearance underneath them as they navigated,
 // because one person uses entry, records, team and coaching in a sitting.
 for (const page of ['workspace', 'workday', 'entry', 'datasheet', 'teamspace', 'coaching', 'reminders', 'profile', 'settings']) {
  assert.equal(d(page, 'ASSOCIATE'), 'signal', page + ' must not flip theme for an associate');
 }
 // The same pages for someone supervising are reading surfaces, not entry surfaces.
 assert.equal(d('workspace', 'MANAGER'), 'ledger');
 assert.equal(d('workday', 'ADMIN'), 'ledger');
 // Records, directories, revenue and reports.
 for (const page of ['datasheet', 'leads', 'revenue', 'reports', 'productivity', 'settings', 'integrations']) {
  assert.equal(d(page, 'ADMIN'), 'ledger', page + ' should read as a ledger');
 }
});

test('an unknown page falls back rather than losing its styling', () => {
 assert.equal(callHelper("directionFor('something-new','ADMIN')"), 'ledger');
 // An associate keeps one direction even on a page nobody has named yet.
 assert.equal(callHelper("directionFor('','ASSOCIATE')"), 'signal');
 assert.equal(callHelper("directionFor('something-new','ASSOCIATE')"), 'signal');
});

test('the scope is written through one guarded helper', () => {
 // A host without a document element must degrade, not throw on the way to login.
 assert.equal(callHelper("setScope('floor')", {documentElement: undefined}), 'floor');
 assert.equal(callHelper("setScope('floor')", {documentElement: {}}), 'floor', 'an element without a dataset must not throw');
 const el = {dataset: {}};
 assert.equal(callHelper("setScope('signal')", {documentElement: el}), 'signal');
 assert.equal(el.dataset.ui, 'signal');
 // Every screen draws through layout(), so applying it there covers all of them.
 assert.match(appSource, /function layout\(content,liveRoot=null\)\{[^\n]*applyDirection\(\)/);
 assert.match(appSource, /function login\([^)]*\)\{(?:resetActivityState\(\);)?setScope\('ledger'\)/);
});

test('every direction defines the whole token set', () => {
 const block = css.slice(css.indexOf('v0.7.2 — INTERFACE DIRECTIONS'));
 const tokensIn = selector => {
  const start = block.indexOf(selector + '{');
  assert.ok(start > -1, selector + ' scope missing');
  return new Set([...block.slice(start, block.indexOf('}', start)).matchAll(/(--[a-z0-9-]+):/g)].map(m => m[1]));
 };
 const base = tokensIn('[data-ui="ledger"]');
 assert.ok(base.size > 25, 'expected a full token set, got ' + base.size);
 for (const scope of ['[data-ui="signal"]', '[data-ui="floor"]']) {
  const missing = [...base].filter(t => !tokensIn(scope).has(t) && t !== '--ease-pop');
  assert.deepEqual(missing, [], scope + ' is missing tokens, so it would inherit the wrong colour');
 }
});

test('severity comes from control flow, not from guessing at words', () => {
 const kind = message => callHelper(`toastKind(${JSON.stringify(message)})`);
 assert.equal(kind('Customer entry saved'), 'good');
 assert.equal(kind('Disposition completed and saved to server'), 'good');
 assert.equal(kind('Unable to reach the sales server'), 'bad');
 assert.equal(kind('Too many login attempts; wait a minute'), 'bad');
 assert.equal(kind('Provider status refreshed'), 'info');
 // Wording alone cannot be trusted: a duplicate rejection carries no failure
 // word, which is why every catch marks its own message explicitly.
 assert.equal(kind('Number already registered; contact your supervisor'), 'info');
 assert.equal((appSource.match(/catch\(e\)\{notify\(e\.message,'bad'\)\}/g) || []).length, 4,
  'every global catch must label its message a failure');
 assert.doesNotMatch(appSource, /catch\(e\)\{notify\(e\.message\)\}/,
  'an unlabelled catch would show a failure as a neutral message');
});

test('messages stack, cap and stay dismissible', () => {
 assert.match(appSource, /function notify\(message,kind\)/, 'notify must keep taking a plain message');
 assert.match(appSource, /while\(toast\.children\.length>4\)toast\.firstElementChild\.remove\(\)/,
  'oldest goes first, so a burst of saves cannot bury one failure');
 assert.match(appSource, /aria-label="Dismiss message"/);
 assert.match(appSource, /k==='bad'\?9000:5000/, 'failures should stay on screen longer than confirmations');
 assert.match(css, /#toast\.stack[^}]*display:grid/);
});

test('quick search is built from the navigation a role actually has', () => {
 // Its own hardcoded list would drift out of the role check; this cannot.
 assert.match(appSource, /function openPalette\(\)\{[\s\S]{0,400}workspaceItems\(\)/);
 assert.match(appSource, /navigationGroupFor\(key\)/);
 assert.match(appSource, /\(e\.metaKey\|\|e\.ctrlKey\)&&!e\.altKey&&e\.key\.toLowerCase\(\)==='k'/);
 assert.match(appSource, /role="listbox"/);
 assert.match(appSource, /aria-selected=/);
 assert.match(appSource, /No page matches that/);
});

test('the dialog moves focus in and hands it back', () => {
 assert.match(appSource, /const opener=document\.activeElement/);
 assert.match(appSource, /opener&&opener\.isConnected&&typeof opener\.focus==='function'/);
 assert.equal((appSource.match(/opener&&opener\.isConnected/g) || []).length, 2,
  'both the dialog and quick search must return focus to whatever opened them');
});

test('motion is dropped for anyone who asks for less of it', () => {
 const reduced = css.slice(css.lastIndexOf('prefers-reduced-motion'));
 for (const selector of ['.bi-toast', '.cmd-box', '.portal-dialog', '.live-dot']) {
  assert.ok(reduced.includes(selector), selector + ' keeps animating under reduced motion');
 }
 assert.match(css, /\.bi-toast-life\{animation:none;transform:scaleX\(0\)\}/);
});
