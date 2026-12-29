// Isolated, sequential acceptance checks. Never contacts production providers.
// A passing local test does not establish production or physical-device acceptance.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[
 [1,'Admin activity across teams',['activity.test.mjs']],
 [2,'Manager and TL isolation',['activity.test.mjs','workflow.test.mjs']],
 [3,'Login and device tracking',['login-security.test.mjs','activity.test.mjs']],
 [4,'Employee onboarding and username',['employee-onboarding.test.mjs','mail.test.mjs']],
 [5,'Daily reports and alert deduplication',['productivity.test.mjs','workflow.test.mjs','job-history.test.mjs']],
 [6,'Realtime configuration and scoped refresh',['expansion-config.test.mjs','workspace-navigation.test.mjs']],
 [7,'Private recording uploads',['workflow.test.mjs']],
 [8,'Provider safety and disabled defaults',['workflow.test.mjs','integration-readiness.test.mjs']],
 [9,'AI review safeguards',['expansion-config.test.mjs','workflow.test.mjs']],
 [10,'Email and push safeguards',['mail.test.mjs','delivery-sync.test.mjs','expansion-config.test.mjs','integration-readiness-http.test.mjs']],
 [11,'Receipts and commissions',['workflow.test.mjs']],
 [12,'Responsive web and PWA checks',['install.test.mjs','workspace-navigation.test.mjs','startup-ui.test.mjs']],
 [13,'Security and database configuration',['api-authorization.test.mjs','postgres-config.test.mjs','deployment-config.test.mjs']],
 [14,'Flutter source checks',['mobile-source.test.mjs']]
];
const env=Object.fromEntries(['PATH','HOME','SystemRoot','WINDIR','TEMP','TMP','TMPDIR','LANG'].filter(k=>process.env[k]!==undefined).map(k=>[k,process.env[k]]));
let failed=0;
const results=new Map();
// Workflow tests share fixtures and must run in their original order. Reuse
// the complete file result for later checkpoints that cover the same workflow.
for(const [id,label,files] of checks){
 console.log('\n'+String(id).padStart(2,'0')+' · '+label);
 let passed=0,ok=true;
 for(const file of files){
  if(!results.has(file)){
   const r=spawnSync(process.execPath,['--test','--test-concurrency=1','tests/'+file],{cwd:root,env,encoding:'utf8',maxBuffer:8*1024*1024});
   const output=(r.stdout||'')+(r.stderr||'');
   const count=Number(output.match(/(?:ℹ|#) pass (\d+)/)?.[1]||0);
   results.set(file,{ok:r.status===0&&count>0,count,output});
  }
  const result=results.get(file);passed+=result.count;
  if(!result.ok){ok=false;console.error(file+': '+result.output.slice(-6000))}
 }
 if(!ok){failed++;console.error('Local check failed.')}
 else console.log('Local test files passed ('+passed+' tests, including shared workflow coverage). Production acceptance remains separate.');
}
console.log('\n'+(failed?failed+' local check groups failed.':'All local check groups passed.')+' Live acceptance remains pending where external access or devices are required.');
process.exitCode=failed?1:0;
