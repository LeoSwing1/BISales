import {postgresConfig,safePgError} from '../postgres.mjs';
import {trustedProxyIPs} from '../server-runtime.mjs';
import {publicURL} from '../mail.mjs';
let failed=false;
function check(label,fn){try{fn();console.log('OK',label)}catch{failed=true;console.log('FIX',label)}}
check('PostgreSQL configuration and TLS',()=>postgresConfig());
check('HTTPS public origin',()=>publicURL());
check('Explicit public origin',()=>{if(!process.env.BI_PUBLIC_URL)throw Error()});
check('Domain matches public origin',()=>{const domain=process.env.BI_DOMAIN;if(!domain||!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(domain)||new URL(publicURL()).hostname!==domain.toLowerCase())throw Error()});
check('Secure cookies',()=>{if(process.env.COOKIE_SECURE!=='true')throw Error()});
check('Trusted proxy IP format',()=>{trustedProxyIPs(process.env.BI_TRUSTED_PROXY_IPS||process.env.BI_PROXY_IP||'172.30.80.2')});
check('No bootstrap password in server environment',()=>{if(process.env.BI_ADMIN_PASSWORD)throw Error()});
check('Persistent worker enabled',()=>{if(process.env.BI_WORKER_ENABLED==='false')throw Error()});
console.log('Configuration checks only. Run npm run db:check to verify the database connection.');
if(failed)process.exitCode=1;
