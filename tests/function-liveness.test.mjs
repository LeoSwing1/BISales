import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/handler.mjs';

test('function liveness works even when database startup is unavailable',async()=>{
 const previous={mode:process.env.BI_DATABASE_MODE,url:process.env.DATABASE_URL,serverless:process.env.BI_SERVERLESS};
 process.env.BI_DATABASE_MODE='postgres';delete process.env.DATABASE_URL;
 const request=async url=>{
  let status,body;
  await handler({url,method:'GET'},{writeHead:s=>{status=s},end:s=>{body=s},headersSent:false});
  return {status,body:JSON.parse(body)};
 };
 try{
  const live=await request('/api/handler?__bi_route=live');
  assert.equal(live.status,200);assert.equal(live.body.service,'bi-sales');
  const health=await request('/api/handler?__bi_route=health');
  assert.equal(health.status,503);assert.equal(health.body.ok,false);
  assert.doesNotMatch(JSON.stringify(health.body),/DATABASE_URL|password|postgres/i);
 }finally{
  for(const [key,value] of [['BI_DATABASE_MODE',previous.mode],['DATABASE_URL',previous.url],['BI_SERVERLESS',previous.serverless]]){
   if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
 }
});
