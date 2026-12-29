import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderTemplate} from './browser-context.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('sign-in help controls override the full-width login button rule',()=>{
 const css=read('public/style.css');
 assert.match(css,/\.login-panel \.learning-actions\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)/);
 assert.match(css,/\.login-panel \.learning-actions button\{[^}]*width:auto;[^}]*min-height:44px/);
});
test('workspace and sign-in expose tutorial, onboarding and IST clock',()=>{
 const bar=renderTemplate('learningBar()');
 assert.match(bar,/data-bi-clock/);
 assert.match(bar,/IST/);
 assert.match(bar,/data-learning="tutorial" aria-pressed="false"/);
 assert.match(bar,/data-learning="onboarding"/);
 assert.match(read('public/app.js'),/\$\{learningBar\(\)\}/);
});
test('clock uses India time across UTC date boundaries',()=>{
 const result=renderTemplate("clockText(new Date('2026-12-29T20:00:00Z'))");
 assert.match(result,/30/);
 assert.match(result,/01:30/);
 assert.match(result,/IST/);
});
test('onboarding is role-specific and contextual tips start hidden',()=>{
 const associate=JSON.stringify(renderTemplate('onboardingSteps("ASSOCIATE")'));
 const auditor=JSON.stringify(renderTemplate('onboardingSteps("AUDITOR")'));
 const signedOut=JSON.stringify(renderTemplate('onboardingSteps("")'));
 assert.match(associate,/entry/);
 assert.doesNotMatch(auditor,/Add a customer/);
 assert.match(signedOut,/Sign in/);
 assert.match(renderTemplate('learningTip("entry")'),/data-learning-tip hidden/);
 assert.match(renderTemplate('learningTip("entry")'),/number, name and notes/);
});
