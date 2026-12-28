// Structural guard for "enforce authorization on the backend for every API endpoint".
//
// server.mjs handles every request in one function. A small number of routes are
// matched before the authentication gate and are therefore reachable without a
// session; everything after the gate requires one. That boundary is load-bearing and
// invisible -- a route added fifteen lines too early is a silent authentication
// bypass that no feature test would catch. These assertions pin it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../server.mjs',import.meta.url),'utf8');
const lines=source.split('\n');
const GATE="check(u,'Sign in required',401)";
const gate=lines.findIndex(l=>l.includes(GATE));

// Reachable without a session, each for a stated reason.
const PUBLIC_ROUTES={
 '/api/live':'liveness probe; returns no account data',
 '/api/health':'health probe; returns version and provisioning state only',
 '/api/login':'issues the session; rate limited per IP and per username',
 '/api/auth/forgot':'password recovery request; rate limited and does not reveal whether an account exists',
 '/api/auth/reset':'password recovery completion; rate limited and consumes a single-use token',
 '/api/jobs/email':'scheduler endpoint; authorized by CRON_SECRET',
 '/api/jobs/push':'scheduler endpoint; authorized by CRON_SECRET',
 '/api/jobs/provider':'scheduler endpoint; authorized by CRON_SECRET'
};

const routesIn=(from,to)=>{
 const found=new Set();
 for(const line of lines.slice(from,to)){
  for(const m of line.matchAll(/p==='(\/api\/[^']*)'/g))found.add(m[1]);
 }
 return found;
};

test('the authentication gate exists exactly once', () => {
 assert.ok(gate>0,'authentication gate not found in server.mjs');
 assert.equal(lines.filter(l=>l.includes(GATE)).length,1,'more than one gate would make the boundary ambiguous');
});

test('only the documented routes are reachable without a session',()=>{
 const unauthenticated=[...routesIn(0,gate)].sort();
 assert.deepEqual(unauthenticated,Object.keys(PUBLIC_ROUTES).sort(),
  'a route was added before the authentication gate, or removed from it. Every route listed '+
  'here is reachable by anyone on the internet: add it to PUBLIC_ROUTES with a justification, '+
  'or move it below the gate.');
});

test('every scheduler endpoint verifies CRON_SECRET in constant time',()=>{
 for(const route of ['/api/jobs/email','/api/jobs/push','/api/jobs/provider']){
  const line=lines.slice(0,gate).find(l=>l.includes("p==='"+route+"'"));
  assert.ok(line,route+' is not handled before the gate');
  assert.match(line,/CRON_SECRET/,route+' must read CRON_SECRET');
  assert.match(line,/timingSafeEqual/,route+' must compare the secret in constant time');
  assert.match(line,/length>=16/,route+' must reject a short or empty secret');
 }
});

test('credential endpoints are rate limited',()=>{
 for(const [route,keys] of [['/api/login',['login:ip:','login:user:']],['/api/auth/forgot',['forgot:ip:','forgot:email:']],['/api/auth/reset',['reset:ip:']]]){
  const line=lines.slice(0,gate).find(l=>l.includes("p==='"+route+"'"));
  assert.ok(line,route+' not found');
  for(const key of keys)assert.ok(line.includes(key),route+' must rate limit on '+key);
 }
});

test('password recovery does not reveal whether an account exists',()=>{
 const line=lines.slice(0,gate).find(l=>l.includes("p==='/api/auth/forgot'"));
 assert.match(line,/If the address belongs to an active account/,'the response must be identical for unknown addresses');
});

test('state-changing requests are checked against a same-origin header',()=>{
 const originCheck=lines.slice(0,gate).find(l=>l.includes('Cross-origin request blocked'));
 assert.ok(originCheck,'missing origin check');
 assert.match(originCheck,/\['GET','HEAD'\]/,'the check must apply to every state-changing method');
 assert.ok(lines.indexOf(originCheck)<gate,'the origin check must run before authenticated routes');
});

test('session cookies stay HttpOnly, SameSite=Strict and Secure in production',()=>{
 const cookie=lines.find(l=>l.includes('bi_session='));
 assert.ok(cookie,'session cookie construction not found');
 assert.match(cookie,/HttpOnly/);
 assert.match(cookie,/SameSite=Strict/);
 assert.match(cookie,/Secure/);
});

test('responses carry the expected security headers',()=>{
 const headerBlock=source.slice(source.indexOf('export async function handleRequest'),gate>0?source.indexOf(lines[gate]):undefined);
 for(const header of ['X-Content-Type-Options','X-Frame-Options','Referrer-Policy','Content-Security-Policy','Permissions-Policy','Strict-Transport-Security']){
  assert.ok(headerBlock.includes(header),'missing header: '+header);
 }
 // HSTS over plain http would pin a developer's browser to https for localhost.
 assert.match(headerBlock,/if\(cloud\|\|process\.env\.COOKIE_SECURE==='true'\)res\.setHeader\('Strict-Transport-Security'/,
  'HSTS must only be sent where the response is served over TLS');
});

test('the readiness endpoint is restricted to administrators',()=>{
 const line=lines.find(l=>l.includes("p==='/api/admin/integration-readiness'"));
 assert.ok(line&&lines.indexOf(line)>gate,'readiness must sit behind the gate');
 assert.match(lines[lines.indexOf(line)+1],/check\(u\.role==='ADMIN'/);
});
