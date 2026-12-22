// Trust only a directly connected reverse proxy explicitly listed by the operator.
import {isIP} from 'node:net';
export function normalizeIP(value){
 const s=String(value||'').trim();
 const mapped=s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
 return mapped&&isIP(mapped[1])===4?mapped[1]:isIP(s)?s:'';
}
export function trustedProxyIPs(value=''){
 const entries=value.split(',').map(s=>s.trim()).filter(Boolean);
 if(entries.some(s=>!normalizeIP(s)))throw new Error('BI_TRUSTED_PROXY_IPS must contain comma-separated IP addresses.');
 return [...new Set(entries.map(normalizeIP))];
}
export function clientAddress(req,{vercel=false,trusted=[]}={}){
 const peer=normalizeIP(req.socket?.remoteAddress);
 if(vercel)return normalizeIP(String(req.headers['x-vercel-forwarded-for']||'').split(',')[0])||peer||'unknown';
 // The bundled Caddy proxy overwrites X-Forwarded-For. Use its final hop only.
 if(peer&&trusted.includes(peer)){
  const forwarded=String(req.headers['x-forwarded-for']||'').split(',').at(-1);
  return normalizeIP(forwarded)||peer;
 }
 return peer||'unknown';
}
// Prevent overlapping ticks, run each job independently, and throttle expensive housekeeping.
export function createWorker({housekeeping,mail,provider,push,now=Date.now,housekeepingMs=300000,onError=()=>{}}){
 let busy=false,lastHousekeeping=null,inFlight=null,stopping=false;
 const state={enabled:true,running:false,last_started:null,last_completed:null,jobs:{}};
 async function runTick(){
  if(busy)return false;
  busy=true;state.running=true;state.last_started=new Date(now()).toISOString();
  try{
   const tasks=[];
   if(lastHousekeeping===null||now()-lastHousekeeping>=housekeepingMs)tasks.push(['housekeeping',housekeeping]);
   tasks.push(['mail',mail],['provider',provider],['push',push]);
   for(const [name,fn] of tasks){
    try{const result=await fn();if(name==='housekeeping')lastHousekeeping=now();
     const disabled=result?.configured===false||result?.enabled===false;
     state.jobs[name]={status:disabled?'disabled':'ok',at:new Date(now()).toISOString()};
    }
    catch(e){state.jobs[name]={status:'failed',at:new Date(now()).toISOString()};onError(name,e)}
   }
   state.last_completed=new Date(now()).toISOString();return true;
  }finally{busy=false;state.running=false}
 }
 function tick(){
  if(stopping||inFlight)return Promise.resolve(false);
  inFlight=runTick().finally(()=>{inFlight=null});return inFlight;
 }
 async function stop(){stopping=true;if(inFlight)await inFlight}
 return {tick,stop,health:()=>({...state,jobs:{...state.jobs}})};
}
