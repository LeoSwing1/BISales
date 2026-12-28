import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const dir=mkdtempSync(join(tmpdir(),'bi-startup-ui-'));
const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{PATH:process.env.PATH,BI_DATABASE_MODE:'sqlite',BI_DB_PATH:join(dir,'test.db'),BI_ADMIN_PASSWORD:'test-admin-password-123',BI_WORKER_ENABLED:'false',HOST:'127.0.0.1',PORT:'0'}});
const closed=new Promise(r=>child.once('close',r));
try{
 const base=await new Promise((resolve,reject)=>{let out='';child.stdout.on('data',b=>{out+=b;const m=out.match(/http:\/\/127\.0\.0\.1:\d+/);if(m)resolve(m[0])});child.once('exit',c=>reject(Error('server exited '+c)))});
 const post=(path,body,cookie)=>fetch(base+'/api'+path,{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
 const login=await post('/login',{username:'admin',password:'test-admin-password-123'});assert.equal(login.status,200);const admin=login.headers.get('set-cookie').split(';')[0];
 const team=await post('/teams',{name:'Sales'},admin);const id=(await team.json()).id;
 assert.equal((await post('/users',{name:'Test Associate',username:'associate',role:'ASSOCIATE',team_id:id,password:'test-associate-password-123'},admin)).status,201);
 const agentLogin=await post('/login',{username:'associate',password:'test-associate-password-123'});assert.equal(agentLogin.status,200);const agent=agentLogin.headers.get('set-cookie').split(';')[0];
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 for(const [label,cookie] of [['signed-out',''],['admin',admin],['associate',agent]]){
  const app={innerHTML:'',inert:false,querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){}};
  const toast={className:'',textContent:''},loading={hidden:false,querySelector:()=>({textContent:''})};
  const documentElement={dataset:{}};
  const document={hidden:false,documentElement,querySelector:s=>s==='#app'?app:s==='#toast'?toast:null,getElementById:s=>s==='brand-loading'?loading:null,addEventListener(){},createElement:()=>({className:'',dataset:{},style:{},innerHTML:'',append(){},addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],remove(){}}),body:{append(){}}};
  const failures=[];
  const context={document,window:{innerWidth:1200,addEventListener(){}},location:{protocol:'http:',hash:'',pathname:'/'},history:{replaceState(){}},File,AbortSignal,URL,console,fetch:async(p,o={})=>{if(['/api/users','/api/teams','/api/calls?mine_open=1','/api/dashboard','/api/onboarding'].includes(p))return new Promise(()=>{});try{return await fetch(base+p,{...o,headers:{...o.headers,...(cookie?{Cookie:cookie}:{})}})}catch(e){failures.push(e.message);throw e}},setTimeout,clearTimeout,setInterval:()=>0,clearInterval,WebSocket:undefined};
  vm.runInNewContext(source,context,{filename:'app.js'});
  for(let i=0;i<240&&!loading.hidden;i++)await new Promise(r=>setTimeout(r,50));
  console.log(label,'rendered with optional requests stalled');
  assert.ok(loading.hidden,'loading overlay did not close');assert.deepEqual(failures,[]);
  assert.ok(app.innerHTML.includes(label==='signed-out'?'Welcome back':label==='admin'?'Workspace home':'Add customer'),'expected screen missing');
 }
}finally{child.kill();await closed;rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100})}
