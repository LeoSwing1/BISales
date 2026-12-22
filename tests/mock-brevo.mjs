// Test transport only; never imported by the production server.
import {writeFileSync,appendFileSync} from 'node:fs';
const original=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
 if(typeof url==='string'&&url.startsWith('https://api.brevo.com/v3/smtp/statistics/events?')){const u=new URL(url);return new Response(JSON.stringify({events:[{messageId:u.searchParams.get('messageId'),email:u.searchParams.get('email'),event:'delivered',date:new Date().toISOString()}]}),{status:200})}
 if(url!=='https://api.brevo.com/v3/smtp/email')return original(url,options);
 const b=JSON.parse(options.body);if(options.headers['api-key']!=='test-only'||!['customer@example.test','admin@example.test','agent@example.test','newinvite@example.test','newmanual@example.test'].includes(b.to[0].email))throw new Error('Unexpected fixture');
 if(process.env.BI_TEST_CAPTURE_MAIL)appendFileSync(process.env.BI_TEST_CAPTURE_MAIL,JSON.stringify(b)+'\n');
 if(process.env.BI_TEST_CAPTURE&&b.textContent.includes('#reset='))writeFileSync(process.env.BI_TEST_CAPTURE,b.textContent);
 if(b.subject==='reject')return new Response('{}',{status:400});
 if(b.subject==='uncertain')throw new Error('Mock timeout');
 return new Response(JSON.stringify({messageId:'mock-message-id'}),{status:201});
};
