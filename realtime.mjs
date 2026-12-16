// Legacy public anon JWT only; never return a Supabase service-role or secret key.
export function realtimeConfig(env=process.env){
 try{const url=new URL(env.BI_REALTIME_URL||'');const key=env.BI_REALTIME_ANON_KEY||'';const [header,body,sig]=key.split('.');if(!header||!body||!sig||key.split('.').length!==3)return null;const claims=JSON.parse(Buffer.from(body,'base64url').toString());if(url.protocol!=='https:'||!/^([a-z0-9]+)\.supabase\.co$/.test(url.hostname)||url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash||claims.role!=='anon'||claims.ref!==url.hostname.split('.')[0])return null;return {url:url.origin,key}}catch{return null}
}
