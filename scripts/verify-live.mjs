// Read-only deployment checks by default. Authentication is explicitly opt-in.
const raw=process.env.BI_VERIFY_URL;
if(!raw)throw new Error('Set BI_VERIFY_URL to the deployed HTTPS origin.');
const base=new URL(raw);
if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||!(base.protocol==='https:'||base.protocol==='http:'&&['localhost','127.0.0.1'].includes(base.hostname)))throw new Error('Use an HTTPS origin or localhost.');
async function request(path,options={}){
 const r=await fetch(new URL(path,base),{...options,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw new Error(path+' returned HTTP '+r.status);
 return {response:r,data:await r.json()};
}
try{
 const {data:h}=await request('/api/health');
 console.log(JSON.stringify({health:'ok',mode:h.mode,database:h.database,worker:h.worker?.jobs?.housekeeping?.status||'unreported'},null,2));
 if(process.argv.includes('--authenticated')){
  if(!process.env.BI_VERIFY_USERNAME||!process.env.BI_VERIFY_PASSWORD)throw new Error('Set BI_VERIFY_USERNAME and BI_VERIFY_PASSWORD securely for authenticated checks.');
  const {response}=await request('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:process.env.BI_VERIFY_USERNAME,password:process.env.BI_VERIFY_PASSWORD})});
  const cookie=response.headers.get('set-cookie')?.split(';')[0];if(!cookie)throw new Error('Login did not return a session cookie.');
  try{
   const {data:me}=await request('/api/me',{headers:{Cookie:cookie}});
   console.log(JSON.stringify({authenticated:true,role:me.role,database:me.database},null,2));
   if(me.role==='ADMIN'){
    const {data:d}=await request('/api/reports/delivery-health',{headers:{Cookie:cookie}});
    console.log(JSON.stringify({brevo_configured:d.brevo_configured,worker_enabled:d.worker_enabled,report_states:d.states},null,2));
   }
  }finally{await request('/api/logout',{method:'POST',headers:{Cookie:cookie}})}
 }
}catch(e){console.error('Verification failed:',e.message);process.exitCode=1}
