// Bounded read-only staging check. Never sends credentials or changes records.
const raw=process.env.BI_STAGING_URL;
if(process.env.BI_STAGING_CONFIRM!=='yes'||!raw)throw new Error('Set BI_STAGING_URL and BI_STAGING_CONFIRM=yes for an approved staging environment.');
const base=new URL(raw);
if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||
 !(base.protocol==='https:'||base.protocol==='http:'&&['localhost','127.0.0.1'].includes(base.hostname)))throw new Error('Use an HTTPS staging origin or localhost.');
function bounded(value,fallback,max){const n=Number(value||fallback);if(!Number.isInteger(n)||n<1||n>max)throw new Error('Invalid test limits');return n}
const count=bounded(process.env.BI_STAGING_REQUESTS,20,100),workers=bounded(process.env.BI_STAGING_CONCURRENCY,2,10);
const times=[];let next=0,failures=0;
async function run(){
 while(next<count){
  next++;const start=performance.now();
  try{const r=await fetch(new URL('/api/health',base),{redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error();await r.json();}
  catch{failures++}
  times.push(performance.now()-start);
 }
}
try{
 const home=await fetch(base,{redirect:'error',signal:AbortSignal.timeout(10000)});
 const headers=Object.fromEntries(['content-security-policy','x-content-type-options','x-frame-options','referrer-policy'].map(k=>[k,!!home.headers.get(k)]));
 await home.body?.cancel();
 await Promise.all(Array.from({length:Math.min(workers,count)},run));
 times.sort((a,b)=>a-b);
 const percentile=p=>Math.round(times[Math.max(0,Math.ceil(times.length*p)-1)]||0);
 console.log(JSON.stringify({requests:count,concurrency:workers,failures,p50_ms:percentile(.5),p95_ms:percentile(.95),security_headers:headers},null,2));
 if(failures||!home.ok||Object.values(headers).some(v=>!v))process.exitCode=1;
}catch{console.error('Staging verification could not complete.');process.exitCode=1}
