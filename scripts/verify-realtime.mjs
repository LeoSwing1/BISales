// Opt-in authenticated check. Creates a temporary session and private channel.
// Does not change leads, calls or notifications and never prints credentials/topics.
import {randomBytes} from 'node:crypto';
const raw=process.env.BI_VERIFY_URL;
if(!raw)throw new Error('Set BI_VERIFY_URL to the deployed HTTPS origin.');
const base=new URL(raw);
if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||
 !(base.protocol==='https:'||base.protocol==='http:'&&['localhost','127.0.0.1'].includes(base.hostname)))throw new Error('Invalid portal origin');
if(!process.env.BI_VERIFY_USERNAME||!process.env.BI_VERIFY_PASSWORD)throw new Error('Set verification credentials securely.');
async function api(path,{cookie,body}={}){
 const r=await fetch(new URL('/api'+path,base),{
  method:body===undefined?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(15000),
  headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
  body:body===undefined?undefined:JSON.stringify(body)
 });
 if(!r.ok)throw new Error('Portal request failed with HTTP '+r.status);
 return {data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
function join(config,topic){
 return new Promise((resolve,reject)=>{
  const url=new URL('/realtime/v1/websocket',config.url);url.protocol='wss:';
  url.searchParams.set('apikey',config.key);url.searchParams.set('vsn','2.0.0');
  const ws=new WebSocket(url);let finished=false;
  const finish=(error,status)=>{if(finished)return;finished=true;clearTimeout(timer);try{ws.close()}catch{};error?reject(error):resolve(status)};
  const timer=setTimeout(()=>finish(new Error('Realtime join timed out')),12000);
  ws.onopen=()=>ws.send(JSON.stringify(['1','1','realtime:'+topic,'phx_join',{
   config:{private:true,broadcast:{ack:false,self:false},presence:{enabled:false,key:''},postgres_changes:[]},access_token:config.key
  }]));
  ws.onmessage=e=>{let msg;try{msg=JSON.parse(String(e.data))}catch{return}
   if(Array.isArray(msg)&&msg[1]==='1'&&msg[3]==='phx_reply')finish(null,msg[4]?.status);
  };
  ws.onerror=()=>finish(new Error('Realtime connection failed'));
  ws.onclose=()=>finish(new Error('Realtime closed before join response'));
 });
}
let cookie;
try{
 const login=await api('/login',{body:{username:process.env.BI_VERIFY_USERNAME,password:process.env.BI_VERIFY_PASSWORD}});
 cookie=login.cookie;if(!cookie)throw new Error('No session cookie returned');
 const {data:c}=await api('/realtime/channel',{cookie});
 if(!c.enabled)throw new Error('Private Realtime is not configured for this deployment');
 const url=new URL(c.url);
 if(url.protocol!=='https:'||!/^([a-z0-9]+)\.supabase\.co$/.test(url.hostname)||!/^bi-sales-[a-f0-9]{64}$/.test(c.topic))throw new Error('Unexpected Realtime configuration');
 const valid=await join(c,c.topic);
 if(valid!=='ok')throw new Error('Authorized private channel join was rejected');
 const invalid=await join(c,'bi-sales-'+randomBytes(32).toString('hex'));
 if(invalid==='ok')throw new Error('An unissued private channel was accepted; review Realtime policies');
 if(invalid!=='error')throw new Error('Unauthorized channel check was inconclusive');
 console.log('Private channel joined; unissued channel rejected. Verify a real update in two sessions separately.');
}catch(e){console.error('Realtime verification failed:',e.message);process.exitCode=1}
finally{if(cookie)try{await api('/logout',{cookie,body:{}})}catch{console.error('Could not close verification session; review active sessions.');process.exitCode=1}}
