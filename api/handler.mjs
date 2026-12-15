// Explicit Vercel Node function: no listener, no schema migration and no worker loop.
let app;
export default async function handler(req,res){
 try{
  process.env.BI_SERVERLESS='true';
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/api/handler'){
   const route=url.searchParams.get('__bi_route');
   if(!route||!/^[-a-zA-Z0-9_/]+$/.test(route)){res.writeHead(404,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Not found'}));return}
   url.pathname='/api/'+route;
  }
  url.searchParams.delete('__bi_route');req.url=url.pathname+url.search;
  if(!app)app=import('../server.mjs');
  const {handleRequest}=await app;
  await handleRequest(req,res);
 }catch(error){
  // server.mjs only exposes sanitized startup errors. Never print connection URLs.
  console.error('BI Sales function initialization:',/^BI Sales startup failed:|^Vercel requires /.test(error.message)?error.message:'Unable to initialize application runtime');
  if(!res.headersSent){res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:'Database or application initialization unavailable. Check Vercel Runtime Logs.'}));}else res.end();
 }
}
