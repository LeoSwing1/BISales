// Transactional email only, sent after explicit human confirmation.
export function brevoConfigured(env=process.env){return Boolean(env.BREVO_API_KEY?.trim()&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.BREVO_SENDER_EMAIL||''))}
export async function sendBrevo({recipient,subject,message,html},env=process.env,transport=fetch){
 if(!brevoConfigured(env))throw new Error('Brevo not configured');
 const response=await transport('https://api.brevo.com/v3/smtp/email',{method:'POST',redirect:'error',headers:{'api-key':env.BREVO_API_KEY.trim(),'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({sender:{email:env.BREVO_SENDER_EMAIL,name:env.BREVO_SENDER_NAME?.trim()||'Bharat Infotechs'},to:[{email:recipient}],subject,textContent:message,...(html?{htmlContent:html}:{})}),signal:AbortSignal.timeout(10000)});
 // Explicit rejection can be retried manually. Network errors and 5xx are uncertain.
 if(!response.ok){const e=new Error('Brevo rejected or could not confirm the request');e.definite=[400,401,403,404,405,422,429].includes(response.status);throw e}
 const result=await response.json();if(typeof result.messageId!=='string'||!result.messageId.trim())throw new Error('Provider message ID missing');return result.messageId.slice(0,500);
}
// Provider event lookup, scoped to a known message identifier and recipient.
export async function brevoDelivery(reference,recipient,env=process.env,transport=fetch){
 if(!brevoConfigured(env))throw new Error('Brevo not configured');
 const params=new URLSearchParams({messageId:reference,email:recipient,limit:'100',days:'90',sort:'desc'});
 const r=await transport('https://api.brevo.com/v3/smtp/statistics/events?'+params,{headers:{'api-key':env.BREVO_API_KEY.trim(),Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new Error('Brevo status lookup failed');
 const data=await r.json(),normalize=id=>String(id||'').replace(/^<|>$/g,'');
 const states={delivered:'DELIVERED',hardbounce:'BOUNCED',blocked:'BLOCKED',invalid:'BOUNCED',error:'FAILED',softbounce:'DEFERRED',deferred:'DEFERRED'};
 const events=(Array.isArray(data.events)?data.events:[]).filter(e=>normalize(e.messageId)===normalize(reference)&&String(e.email||'').toLowerCase()===recipient.toLowerCase()).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
 for(const e of events){const state=states[String(e.event).toLowerCase().replace(/[^a-z]/g,'')];if(state)return state}return null;
}
