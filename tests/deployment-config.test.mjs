// Deployment configuration contracts.
//
// These are the failures that do not show up until a deploy: a lockfile that makes
// `npm ci` exit non-zero, an example environment file that has drifted from what
// production actually needs, a security header quietly dropped from vercel.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const pkg=JSON.parse(read('package.json'));
const lock=JSON.parse(read('package-lock.json'));
const vercel=JSON.parse(read('vercel.json'));
// Normalize Windows CRLF checkouts before parsing environment values.
const envExample=read('.env.example').replace(/\r\n/g,'\n');

test('package-lock.json covers every declared dependency so npm ci can install',()=>{
 // `npm ci` fails outright when the lockfile is missing a declared dependency, which
 // takes the Vercel build with it. web-push is optional to *run* but still has to be
 // resolvable in the lockfile.
 const declared={...pkg.dependencies,...pkg.optionalDependencies,...pkg.devDependencies};
 for(const name of Object.keys(declared)){
  assert.ok(lock.packages['node_modules/'+name],
   name+' is declared in package.json but missing from package-lock.json; run npm install and commit the lockfile');
 }
 assert.equal(lock.lockfileVersion>=2,true,'lockfile must carry resolved dependency metadata');
 assert.equal(lock.name,pkg.name);
});

test('node version is pinned consistently for the serverless runtime',()=>{
 assert.match(pkg.engines.node,/^22/);
});

test('.env.example documents every variable production reads, with placeholders only',()=>{
 const required={
  BI_DATABASE_MODE:'postgres',
  BI_PG_POOL_SIZE:'2',
  COOKIE_SECURE:'true',
  BI_WORKER_ENABLED:'false',
  BI_PUBLIC_URL:'https://bi-sales.vercel.app',
  BREVO_SENDER_NAME:'Bharat Infotechs',
  TRANSCRIPTION_ENABLED:'false',
  TRANSCRIPTION_MODEL:'gpt-transcribe',
  TRANSCRIPTION_SPLIT_STEREO:'false',
  AI_INSIGHTS_ENABLED:'false',
  AI_INSIGHTS_MODEL:'gpt-5-mini',
  EXOTEL_ENABLED:'false',
  EXOTEL_HOST:'api.in.exotel.com',
  BI_PUSH_SUBJECT:'mailto:infotechsbharat@gmail.com',
  HOST:'127.0.0.1',
  PORT:'3000'
 };
 const values=Object.fromEntries(envExample.split('\n')
  .filter(l=>/^[A-Z0-9_]+=/.test(l))
  .map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1)]));
 for(const [key,value] of Object.entries(required)){
  assert.equal(values[key],value,key+' must be documented as '+value);
 }
 for(const key of ['DATABASE_URL','BI_PG_CA_BASE64','BI_PG_CA_FILE','BREVO_API_KEY','BREVO_SENDER_EMAIL','CRON_SECRET','BI_REALTIME_URL','BI_REALTIME_ANON_KEY','BI_PUSH_PUBLIC_KEY','BI_PUSH_PRIVATE_KEY','OPENAI_API_KEY','EXOTEL_SID','EXOTEL_KEY','EXOTEL_TOKEN','EXOTEL_CALLER_ID']){
  assert.ok(key in values,key+' must be present in .env.example');
 }
 // Placeholders, never real values.
 assert.match(values.DATABASE_URL,/PROJECT_REF|URL_ENCODED_PASSWORD|POOLER_HOST/);
 assert.match(values.DATABASE_URL,/sslmode=verify-full/,'TLS verification must be shown as required');
 assert.match(values.BI_REALTIME_URL,/PROJECT_REF/);
 assert.equal(values.BI_PUSH_PRIVATE_KEY,'','a private key must never be committed');
 assert.equal(values.CRON_SECRET,'','a cron secret must never be committed');
 assert.equal(values.BI_ADMIN_PASSWORD,'','an initial admin password must never be hardcoded');
});

test('.env.example contains no credential-shaped values',()=>{
 for(const line of envExample.split('\n')){
  if(!/^[A-Z0-9_]+=/.test(line))continue;
  const value=line.slice(line.indexOf('=')+1);
  assert.doesNotMatch(value,/^xkeysib-/,'a real Brevo key is present: '+line.split('=')[0]);
  assert.doesNotMatch(value,/^sk-[A-Za-z0-9]/,'a real OpenAI key is present: '+line.split('=')[0]);
  assert.doesNotMatch(value,/^eyJ[A-Za-z0-9_-]{20,}/,'a real JWT is present: '+line.split('=')[0]);
  assert.doesNotMatch(value,/postgresql:\/\/[^:]+:[^@P]{8,}@/,'a real database password is present: '+line.split('=')[0]);
 }
});

test('vercel.json keeps the security headers and authenticated cron schedules',()=>{
 const global=vercel.headers.find(h=>h.source==='/(.*)');
 const keys=Object.fromEntries(global.headers.map(h=>[h.key,h.value]));
 for(const header of ['X-Content-Type-Options','X-Frame-Options','Referrer-Policy','Content-Security-Policy','Strict-Transport-Security','Permissions-Policy']){
  assert.ok(keys[header],'missing header in vercel.json: '+header);
 }
 assert.match(keys['Strict-Transport-Security'],/max-age=\d{7,}/,'HSTS max-age must be at least a few months');
 assert.match(keys['Content-Security-Policy'],/frame-ancestors 'none'/);
 assert.match(keys['Content-Security-Policy'],/base-uri 'none'/);
 assert.doesNotMatch(keys['Content-Security-Policy'],/unsafe-inline|unsafe-eval/,'the portal must not need inline script or style');
 assert.equal(vercel.outputDirectory,'public');
 for(const job of vercel.crons)assert.match(job.path,/^\/api\/jobs\//);
 assert.equal(new Set(vercel.crons.map(c=>c.path)).size,vercel.crons.length,'duplicate cron paths');
});

test('the api rewrite only forwards safe route names',()=>{
 const rewrite=vercel.rewrites.find(r=>r.source==='/api/:path*');
 assert.ok(rewrite,'api rewrite missing');
 assert.match(rewrite.destination,/__bi_route=:path\*/);
 // The handler validates the forwarded route before dispatching.
 assert.match(read('api/handler.mjs'),/\^\[-a-zA-Z0-9_\/\]\+\$/,'handler must validate the forwarded route');
});

test('gitignore keeps secrets and local data out of the repository',()=>{
 const ignored=read('.gitignore').split('\n').map(l=>l.trim());
 for(const pattern of ['.env','.env.*','!.env.example','node_modules/','*.db*','*.pem','*.key']){
  assert.ok(ignored.includes(pattern),'.gitignore must contain '+pattern);
 }
});

test('browsers are told to fetch fresh assets on every release', () => {
 // index.html asks for /style.css?v=... and /app.js?v=... . The token is the only
 // thing that makes a browser re-download them, and both files are served with a
 // long cache life. v0.7.1 and v0.7.2 each rewrote large parts of both files while
 // leaving the token at "7.0-navigation8", so the deploy was correct and every
 // returning browser still rendered the previous release from its own cache.
 // Tying the token to the package version makes a release bust the cache by
 // construction, and this test makes a forgotten bump fail before it ships.
 const html = read('public/index.html');
 const tokens = [...html.matchAll(/(?:href|src)="\/(?:style\.css|app\.js|install\.js)\?v=([^"]+)"/g)].map(m => m[1]);
 assert.equal(tokens.length, 3, 'expected style.css, app.js and install.js to carry a version token');
 for (const token of tokens) {
  assert.equal(token, pkg.version,
   `asset token "${token}" does not match package.json version "${pkg.version}"; returning browsers would keep the cached copy of the previous release`);
 }
});
